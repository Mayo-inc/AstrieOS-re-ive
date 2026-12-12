/* Touch – die laufende osu!-Beatmap auf der Startseite.
 *
 * Wie der „lebendige Desktop“ von Orbit, nur fürs Handy: Läuft eine Beatmap mit Video oder Storyboard, wird
 * beides zum Hintergrund der Startseite (in allen drei Designs, im Element .Tm-hg). Das Hintergrundbild der Map
 * liegt darunter; Video und Storyboard laufen genau mit der Musik mit.
 *   - Video: braucht osu! › „Beatmap-Video“ (oder „Effekte automatisch“)
 *   - Storyboard: braucht osu! › „Beatmap-Storyboard“ (oder „Effekte automatisch“)
 *   - Hat die Map beides nicht, bleibt der normale Hintergrund.
 * Gezeichnet wird nur, solange man die Startseite sieht (keine App offen, Tab sichtbar) – das schont den Akku.
 * Läuft das Storyboard schon im Mediaplayer, wird dessen Szene wiederverwendet (kein zweites Einlesen).
 * Ausschalten: Einstellungen › Touch & Handy › „Beatmap auf der Startseite“. */
const TouchBeatmap = {
    track: null,        // Titel, dessen Beatmap gerade gezeigt wird (null = nichts)
    bildUrl: '',        // Hintergrundbild der Map
    verdeckt: false,    // Storyboard verdeckt das Hintergrundbild selbst
    video: null,
    versatz: 0,
    canvas: null,
    sb: null,           // { bild } aus Storyboard.erstellen
    _token: 0,
    _ziel: null,

    T() { return window.Touch; },
    an() { return this.T()?._ns?.()?.getSetting?.('touchBeatmap', 'an') !== 'aus'; },

    /** osu!-Einstellung erlaubt das (oder „Effekte automatisch“)? */
    _erlaubt(was) {
        const o = window.Osu?.options?.() || {};
        return Boolean(o.enabled && (o[was] || o.autoEffects));
    },

    _name(datei) { return String(datei?.name || datei || '').toLowerCase().split('/').pop(); },

    /** Prüft, ob sich Titel, Design oder Einstellungen geändert haben (läuft alle 400 ms und bei Ereignissen). */
    pruefen() {
        const T = this.T();
        const mp = window.Mediaplayer;
        const track = T?.aktiv && this.an() ? mp?.tracks?.[mp.currentIndex] || null : null;
        const beatmap = track?.type === 'osu' ? track.beatmap : null;
        const files = track?.files || [];
        const hatVideo = Boolean(beatmap?.videoFilename && this._erlaubt('video') && files.some(f => this._name(f) === this._name(beatmap.videoFilename)));
        const hatSb = Boolean(beatmap && this._erlaubt('storyboard') && files.some(f => /\.(osb|osu)$/i.test(f.name || '')));
        const soll = hatVideo || hatSb ? track : null;
        const schluessel = soll ? `${soll.id}|${hatVideo}|${hatSb}` : '';
        if (schluessel === (this._schluessel || '')) {
            this._einbauen();
            return;
        }
        this._schluessel = schluessel;
        this._weg();
        this.track = soll;
        if (soll) {
            const bg = beatmap.backgroundFilename && files.find(f => this._name(f) === this._name(beatmap.backgroundFilename));
            this.bildUrl = bg && mp.assetUrl ? mp.assetUrl(soll, bg) : '';
            if (hatVideo) {
                const asset = files.find(f => this._name(f) === this._name(beatmap.videoFilename));
                const video = document.createElement('video');
                video.className = 'Touch-bm-video';
                video.muted = true;
                video.playsInline = true;
                video.preload = 'auto';
                video.setAttribute('muted', '');
                video.setAttribute('playsinline', '');
                video.setAttribute('aria-hidden', 'true');
                video.src = mp.assetUrl(soll, asset);
                this.video = video;
                this.versatz = (beatmap.videoOffset || 0) / 1000;
            }
            if (hatSb) this._storyboardLaden(soll);
            this._einbauen();
            this._schleife();
        }
        T?._hintergrundAnwenden?.();
    },

    async _storyboardLaden(track) {
        const token = ++this._token;
        try {
            await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Storyboard.js');
            const mp = window.Mediaplayer;
            let szene = mp?.storyboard?.bild?.szene && mp.tracks[mp.currentIndex] === track ? mp.storyboard.bild.szene : null;
            szene ||= await window.Storyboard?.ausDateien(track.files.map(f => ({ name: f.name, blob: f.blob })), track.beatmap);
            if (!szene || token !== this._token || this.track !== track) return;
            const canvas = document.createElement('canvas');
            canvas.className = 'Touch-bm-sb';
            canvas.setAttribute('aria-hidden', 'true');
            this.canvas = canvas;
            this.sb = { bild: window.Storyboard.erstellen(canvas, szene) };
            this.verdeckt = Boolean(szene.hintergrundVerdeckt);
            this._einbauen();
            this.T()?._hintergrundAnwenden?.();
        } catch (fehler) {
            console.warn('[Touch] Storyboard für die Startseite nicht ladbar:', fehler);
        }
    },

    /** Video und Storyboard in den Hintergrund des aktiven Designs hängen (nach einem Design-Wechsel neu). */
    _einbauen() {
        const T = this.T();
        const ziel = T?.aktiv ? T._designs?.[T.design]?.root?.querySelector('.Tm-hg') : null;
        this._ziel = ziel;
        if (!ziel) return;
        [this.video, this.canvas].forEach(el => { if (el && el.parentNode !== ziel) ziel.append(el); });
    },

    _weg() {
        this._token += 1;
        window.RenderKern?.stop?.('touch-beatmap');
        this.sb?.bild.zerstoeren();
        this.sb = null;
        this.canvas?.remove();
        this.canvas = null;
        if (this.video) {
            this.video.pause();
            this.video.removeAttribute('src');
            this.video.load();
            this.video.remove();
        }
        this.video = null;
        this.track = null;
        this.bildUrl = '';
        this.verdeckt = false;
    },

    /** Startseite zu sehen? (keine App offen, Tab sichtbar, kein Vollbild-Blatt darüber egal) */
    _sichtbar() {
        const T = this.T();
        if (!(T?.aktiv && !T.appOffen?.() && !document.hidden && this._ziel?.isConnected)) return false;
        // Hintergrund im Design überhaupt an? (Material ohne Hintergrundbild: .Tm-hg ist display: none –
        // sonst würde das Storyboard jedes Bild unsichtbar weitergezeichnet, gemessen 56 statt 60 FPS am S10+.)
        // Alle 250 ms neu prüfen statt in jedem Frame (checkVisibility rechnet Styles nach).
        const jetzt = performance.now();
        if (jetzt - (this._sichtGeprueft || 0) > 250) {
            this._sichtGeprueft = jetzt;
            this._hgSichtbar = this._ziel.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) ?? true;
        }
        return this._hgSichtbar;
    },

    _schleife() {
        if (!window.RenderKern || RenderKern.isActive('touch-beatmap')) return;
        RenderKern.run('touch-beatmap', () => {
            if (!this.track) return false;
            const audio = window.Mediaplayer?.audio;
            if (!audio) return true;
            if (!this._sichtbar()) {
                if (this.video && !this.video.paused) this.video.pause();
                return true;
            }
            const t = audio.currentTime || 0;
            this._videoSync(audio, t);
            this.sb?.bild.zeichnen(t * 1000);
            return true;
        }, { priority: 27 });
    },

    /** Stumm mit der Musik mitlaufen (wie die Bühne in Orbit). */
    _videoSync(audio, t) {
        const video = this.video;
        if (!video) return;
        const soll = t - this.versatz;
        const vorher = soll < 0;
        video.classList.toggle('wartet', vorher);
        if (vorher || audio.paused) {
            if (!video.paused) video.pause();
            if (vorher) return;
        }
        const dauer = video.duration;
        if (video.readyState >= 1 && (!dauer || soll < dauer) && Math.abs(video.currentTime - soll) > (audio.paused ? 0.05 : 0.3)) {
            try { video.currentTime = soll; } catch { /* noch nicht bereit */ }
        }
        if (!audio.paused && video.paused && (!dauer || soll < dauer)) video.play().catch(() => {});
    },

    init() {
        const pruefen = () => this.pruefen();
        ['astrie-touch', 'astrie-cover-art', 'astrie-touch-beatmap'].forEach(typ => window.addEventListener(typ, () => window.setTimeout(pruefen, 0)));
        // Titelwechsel, osu!-Einstellungen und Design-Wechsel ohne eigenes Ereignis: kurz nachsehen (billig)
        window.setInterval(pruefen, 400);
    }
};

window.TouchBeatmap = TouchBeatmap;
TouchBeatmap.init();
