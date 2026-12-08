// Fenster-Player für Audio- und Videodateien (aus dem Dateimanager geöffnet).
// - Läuft über Web Audio: folgt „Gesamtlautstärke“ / „Gesamtlautstärke (Fenster inaktiv)“
//   und dem Popup-/Inaktiv-Dämpfer (AudioMuffle in Soundeffekt.js).
// - Video: Steuerleiste blendet sich aus, wenn die Maus ein paar Sekunden still steht.
// - Audio: Cover (aus der MP3), cava-artiger Visualizer, Hintergrund aus dem Cover.
// - osu!: .osz/.osu mit Hintergrundbild, Schwierigkeitswahl, Hitsounds und Kiai-Time (Osu.js).
const FensterPlayer = {
    IDLE_MS: 2500,
    SPEEDS: [0.5, 0.75, 1, 1.25, 1.5, 2],
    context: null,
    players: new Set(),
    _listening: false,

    ICONS: {
        play: '<path d="M8 5v14l11-7z"/>',
        pause: '<path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>',
        back: '<path d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/><text x="12" y="16.2" text-anchor="middle" font-size="6.4" font-weight="700" font-family="Arial, sans-serif">10</text>',
        forward: '<path transform="matrix(-1 0 0 1 24 0)" d="M12 5V1L7 6l5 5V7c3.31 0 6 2.69 6 6s-2.69 6-6 6-6-2.69-6-6H4c0 4.42 3.58 8 8 8s8-3.58 8-8-3.58-8-8-8z"/><text x="12" y="16.2" text-anchor="middle" font-size="6.4" font-weight="700" font-family="Arial, sans-serif">10</text>',
        volumeUp: '<path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/>',
        volumeDown: '<path d="M18.5 12c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM5 9v6h4l5 5V4L9 9H5z"/>',
        volumeOff: '<path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3 3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73l-9-9L4.27 3zM12 4 9.91 6.09 12 8.18V4z"/>',
        download: '<path d="M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z"/>',
        loop: '<path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z"/>',
        pip: '<path d="M19 11h-8v6h8v-6zm4 8V4.98C23 3.88 22.1 3 21 3H3c-1.1 0-2 .88-2 1.98V19c0 1.1.9 2 2 2h18c1.1 0 2-.9 2-2zm-2 .02H3V4.97h18v14.05z"/>',
        fullscreen: '<path d="M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z"/>',
        fullscreenExit: '<path d="M5 16h3v3h2v-5H5v2zm3-8H5v2h5V5H8v3zm6 11h2v-3h3v-2h-5v5zm2-11V5h-2v5h5V8h-3z"/>',
        note: '<path d="M12 3v10.55c-.59-.34-1.27-.55-2-.55-2.21 0-4 1.79-4 4s1.79 4 4 4 4-1.79 4-4V7h4V3h-6z"/>'
    },

    icon(name) {
        return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${this.ICONS[name] || ''}</svg>`;
    },

    // ------------------------------------------------------------------ Lautstärke

    localVolume() {
        return Math.max(0, Math.min(100, Number(window.Nutzerspeicher?.getSetting?.('fensterPlayerVolume', 85)) || 0));
    },

    // Gesamtlautstärke aus den Einstellungen (bei verlassenem Fenster die „inaktiv“-Lautstärke).
    masterVolume() {
        const key = window.AudioMuffle?.inactive ? 'inactiveVolume' : 'musicVolume';
        return (window.Nutzerspeicher?.audioSetting?.(key) ?? 60) / 100;
    },

    effectiveVolume(player) {
        if (player.media.muted) return 0;
        return this.localVolume() / 100 * this.masterVolume();
    },

    applyVolume(player, smooth = false) {
        const volume = this.effectiveVolume(player);
        if (player.nodes) {
            const gain = player.nodes.gain.gain;
            const now = this.context.currentTime;
            gain.cancelScheduledValues(now);
            gain.setTargetAtTime(volume, now, smooth ? 0.12 : 0.015);
        } else {
            player.media.volume = Math.max(0, Math.min(1, volume));
        }
        player.renderVolume?.();
    },

    _listen() {
        if (this._listening) return;
        this._listening = true;
        const all = () => this.players.forEach(player => this.applyVolume(player, true));
        window.addEventListener('astrie-inactive-change', all);
        window.addEventListener('astrie-volume-change', all);
    },

    // Web Audio erst anschließen, wenn der Kontext läuft (sonst wäre das Element stumm).
    async connect(player) {
        if (player.nodes) return player.nodes;
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return null;
        try {
            if (!this.context) this.context = new AudioContextClass();
            if (this.context.state === 'suspended') await this.context.resume();
            if (this.context.state !== 'running' || player.nodes || player.closed) return player.nodes || null;
            const source = this.context.createMediaElementSource(player.media);
            const analyser = this.context.createAnalyser();
            analyser.fftSize = 8192;
            analyser.smoothingTimeConstant = 0.5;
            analyser.minDecibels = -95;
            analyser.maxDecibels = -25;
            const gain = this.context.createGain();
            gain.gain.value = player.media.volume;
            source.connect(analyser);
            analyser.connect(gain);
            gain.connect(window.AudioMuffle?.attach(this.context) || this.context.destination);
            player.media.volume = 1;
            player.nodes = { source, analyser, gain };
            this.applyVolume(player);
            return player.nodes;
        } catch (error) {
            console.warn('[FensterPlayer] Läuft ohne Web Audio:', error);
            return null;
        }
    },

    // ------------------------------------------------------------------ Aufbau

    el(tag, className, attributes = {}) {
        const element = document.createElement(tag);
        if (className) element.className = className;
        Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
        return element;
    },

    button(icon, label, className = '') {
        const button = this.el('button', `Fp-btn ${className}`.trim(), { type: 'button', 'aria-label': label, title: label });
        button.innerHTML = this.icon(icon);
        return button;
    },

    formatTime(value) {
        if (!Number.isFinite(value)) return '0:00';
        const total = Math.max(0, Math.floor(value));
        const hours = Math.floor(total / 3600);
        const minutes = Math.floor(total / 60) % 60;
        const seconds = String(total % 60).padStart(2, '0');
        return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`;
    },

    formatSize(bytes) {
        if (!bytes) return '';
        const units = ['B', 'KB', 'MB', 'GB'];
        let value = bytes;
        let unit = 0;
        while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++; }
        return `${value.toLocaleString((window.Sprache?.locale || 'de-DE'), { maximumFractionDigits: unit ? 1 : 0 })} ${units[unit]}`;
    },

    loadStyles() {
        if (document.querySelector('link[data-fenster-player-styles]')) return;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = '/ui/Ui_css/Fenster-player.css';
        link.dataset.fensterPlayerStyles = 'true';
        document.head.append(link);
    },

    /**
     * Baut den Player in `viewer` ein.
     * @param {{entry: {name: string, blob: Blob}, type: 'audio'|'video'|'osu', viewer: HTMLElement,
     *          windowId: string, onClose: (fn: Function) => void, onDownload: Function,
     *          osu?: {maps: Array, files: Array}}} options  osu: Ergebnis von loadOsu()
     */
    create({ entry, type, viewer, windowId, onClose, onDownload, osu = null }) {
        this._listen();
        this.loadStyles();
        const isVideo = type === 'video';
        const media = document.createElement(isVideo ? 'video' : 'audio');
        media.className = 'Fp-media';
        media.preload = 'metadata';
        media.playsInline = true;
        const startMap = osu?.maps[0] || null;
        media.src = URL.createObjectURL(startMap ? startMap.audio.blob : entry.blob);

        const kind = isVideo ? 'Video' : osu ? 'osu!-Beatmap' : 'Audio';
        const root = this.el('div', `Fp ${isVideo ? 'Fp-video' : 'Fp-audio'}${osu ? ' Fp-osu' : ''}`, { tabindex: '0', 'aria-label': `${kind}: ${entry.name}` });
        const player = { root, media, entry, windowId, nodes: null, closed: false, renderVolume: null, osu: null };
        this.players.add(player);

        // --- Zeitleiste
        const seekWrap = this.el('div', 'Fp-seek');
        const seek = this.el('input', 'Fp-seek-input', { type: 'range', min: '0', max: '1000', value: '0', step: '1', 'aria-label': 'Wiedergabeposition' });
        const seekTip = this.el('span', 'Fp-seek-tip', { 'aria-hidden': 'true' });
        seekWrap.append(seek, seekTip);

        // --- Bedienleiste
        const play = this.button('play', 'Abspielen', 'Fp-play');
        const back = this.button('back', '10 Sekunden zurück');
        const forward = this.button('forward', '10 Sekunden vor');
        const mute = this.button('volumeUp', 'Stummschalten', 'Fp-mute');
        const volume = this.el('input', 'Fp-volume', { type: 'range', min: '0', max: '100', step: '1', 'aria-label': 'Lautstärke' });
        volume.value = String(this.localVolume());
        const volumeGroup = this.el('div', 'Fp-volume-group');
        volumeGroup.append(mute, volume);
        const time = this.el('span', 'Fp-time');
        const current = this.el('span');
        const duration = this.el('span', 'Fp-time-total');
        current.textContent = '0:00';
        duration.textContent = '0:00';
        time.append(current, document.createTextNode(' / '), duration);

        const speed = this.el('button', 'Fp-btn Fp-speed', { type: 'button', 'aria-label': 'Wiedergabegeschwindigkeit', title: 'Wiedergabegeschwindigkeit' });
        speed.textContent = '1×';
        const loop = this.button('loop', 'Wiederholen', 'Fp-loop');
        loop.setAttribute('aria-pressed', 'false');
        const download = this.button('download', 'Herunterladen');

        const left = this.el('div', 'Fp-row-left');
        left.append(play, back, forward, volumeGroup, time);
        const right = this.el('div', 'Fp-row-right');
        right.append(speed, loop, download);
        const row = this.el('div', 'Fp-row');
        row.append(left, right);
        const chrome = this.el('div', 'Fp-chrome');
        chrome.append(seekWrap, row);

        const message = this.el('div', 'Fp-message', { role: 'status', 'aria-live': 'polite' });
        let messageTimer = 0;
        const say = (text, sticky = false) => {
            message.textContent = text;
            message.classList.add('is-visible');
            window.clearTimeout(messageTimer);
            if (!sticky) messageTimer = window.setTimeout(() => message.classList.remove('is-visible'), 2200);
        };

        let fullscreen = null;
        let pip = null;
        let flash = null;
        let canvas = null;
        let subline = null;

        if (isVideo) {
            const stage = this.el('div', 'Fp-stage');
            flash = this.el('div', 'Fp-flash', { 'aria-hidden': 'true' });
            const bigPlay = this.button('play', 'Abspielen', 'Fp-bigplay');
            stage.append(media, flash, bigPlay);
            bigPlay.addEventListener('click', event => { event.stopPropagation(); toggle(); });
            stage.addEventListener('click', () => { toggle(); showFlash(); });
            stage.addEventListener('dblclick', () => toggleFullscreen());
            const top = this.el('div', 'Fp-top');
            const title = this.el('strong', 'Fp-top-title');
            title.textContent = entry.name;
            top.append(title);

            if (document.pictureInPictureEnabled && !media.disablePictureInPicture) {
                pip = this.button('pip', 'Bild im Bild');
                pip.addEventListener('click', async () => {
                    try {
                        if (document.pictureInPictureElement === media) await document.exitPictureInPicture();
                        else await media.requestPictureInPicture();
                    } catch { say('Bild im Bild ist gerade nicht möglich.'); }
                });
                right.append(pip);
            }
            fullscreen = this.button('fullscreen', 'Vollbild', 'Fp-fullscreen');
            fullscreen.addEventListener('click', () => toggleFullscreen());
            right.append(fullscreen);
            root.append(stage, top, chrome, message);
        } else {
            const backdrop = this.el('div', 'Fp-backdrop', { 'aria-hidden': 'true' });
            const cover = this.el('div', 'Fp-cover');
            cover.innerHTML = this.icon('note');
            const meta = this.el('div', 'Fp-meta');
            const title = this.el('strong', 'Fp-title');
            title.textContent = entry.name.replace(/\.[^.]+$/, '') || entry.name;
            subline = this.el('span', 'Fp-sub');
            const extension = (entry.name.match(/\.([^.]+)$/)?.[1] || 'Audio').toUpperCase();
            subline.dataset.base = [extension, this.formatSize(entry.blob?.size)].filter(Boolean).join(' · ');
            subline.textContent = subline.dataset.base;
            meta.append(title, subline);
            const hero = this.el('div', 'Fp-hero');
            hero.append(cover, meta);
            canvas = this.el('canvas', 'Fp-viz', { 'aria-hidden': 'true' });
            root.append(backdrop, hero, canvas, chrome, message, media);
            const showCover = url => {
                if (!url || player.closed) return;
                const image = new Image();
                image.alt = '';
                image.decoding = 'async';
                image.src = url;
                image.decode().catch(() => {}).then(() => {
                    if (player.closed) return;
                    cover.replaceChildren(image);
                    cover.classList.add('has-image');
                    backdrop.style.backgroundImage = `url("${url}")`;
                    root.classList.add('has-cover');
                });
            };
            if (osu) {
                // osu!: „Artist – Titel“, Schwierigkeit + Mapper, Hintergrundbild als Cover.
                const applyMap = map => {
                    const beatmap = map.beatmap;
                    title.textContent = [beatmap.artist, beatmap.title].filter(Boolean).join(' – ') || entry.name;
                    subline.dataset.base = ['osu!', beatmap.creator && `gemappt von ${beatmap.creator}`].filter(Boolean).join(' · ');
                    subline.textContent = subline.dataset.base;
                    if (map.background) {
                        if (!map.coverUrl) map.coverUrl = URL.createObjectURL(map.background.blob);
                        showCover(map.coverUrl);
                    }
                };
                player.osu = { maps: osu.maps, files: osu.files, index: 0, track: null };
                this.selectMap(player, 0);
                applyMap(startMap);
                if (osu.maps.length > 1) {
                    const select = this.el('select', 'Fp-diff', { 'aria-label': 'Schwierigkeit' });
                    osu.maps.forEach((map, index) => {
                        const option = this.el('option');
                        option.value = String(index);
                        option.textContent = map.beatmap.difficultyName || `Schwierigkeit ${index + 1}`;
                        select.append(option);
                    });
                    select.addEventListener('change', () => {
                        this.selectMap(player, Number(select.value));
                        applyMap(player.osu.maps[player.osu.index]);
                        renderState();
                        say(`Schwierigkeit: ${select.selectedOptions[0]?.textContent}`);
                    });
                    meta.append(select);
                } else if (startMap.beatmap.difficultyName) {
                    const badge = this.el('span', 'Fp-diff-badge');
                    badge.textContent = startMap.beatmap.difficultyName;
                    meta.append(badge);
                }
            } else {
                this.loadCover(entry).then(url => {
                    if (!url || player.closed) return;
                    player.coverUrl = url;
                    showCover(url);
                });
            }
        }
        viewer.replaceChildren(root);

        // --- Wiedergabe
        const toggle = () => {
            if (media.paused || media.ended) {
                this.connect(player);
                media.play().catch(() => say('Drücke auf Abspielen, um die Wiedergabe zu starten.'));
            } else media.pause();
        };
        const showFlash = () => {
            if (!flash) return;
            flash.innerHTML = this.icon(media.paused ? 'pause' : 'play');
            flash.classList.remove('is-on');
            void flash.offsetWidth;
            flash.classList.add('is-on');
        };
        const skip = seconds => {
            if (!Number.isFinite(media.duration)) return;
            media.currentTime = Math.max(0, Math.min(media.duration, media.currentTime + seconds));
            render();
        };
        play.addEventListener('click', toggle);
        back.addEventListener('click', () => skip(-10));
        forward.addEventListener('click', () => skip(10));

        // --- Lautstärke (für alle Fenster-Player gemeinsam gespeichert)
        player.renderVolume = () => {
            const value = media.muted ? 0 : Number(volume.value);
            const icon = value <= 0 ? 'volumeOff' : value < 50 ? 'volumeDown' : 'volumeUp';
            if (mute.dataset.icon !== icon) {
                mute.dataset.icon = icon;
                mute.innerHTML = this.icon(icon);
            }
            const label = media.muted ? 'Ton einschalten' : 'Stummschalten';
            mute.setAttribute('aria-label', label);
            mute.title = label;
            volume.style.setProperty('--fill', `${value}%`);
        };
        mute.addEventListener('click', () => {
            media.muted = !media.muted;
            if (!media.muted && Number(volume.value) === 0) volume.value = '40';
            this.applyVolume(player);
        });
        volume.addEventListener('input', () => {
            media.muted = false;
            window.Nutzerspeicher?.setSetting?.('fensterPlayerVolume', Number(volume.value));
            this.players.forEach(other => {
                if (other !== player) other.root.querySelector('.Fp-volume').value = volume.value;
                this.applyVolume(other);
            });
        });

        speed.addEventListener('click', () => {
            const index = this.SPEEDS.indexOf(media.playbackRate);
            media.playbackRate = this.SPEEDS[(index + 1) % this.SPEEDS.length] || 1;
            speed.textContent = `${String(media.playbackRate).replace('.', ',')}×`;
            speed.classList.toggle('is-active', media.playbackRate !== 1);
        });
        loop.addEventListener('click', () => {
            media.loop = !media.loop;
            loop.setAttribute('aria-pressed', String(media.loop));
        });
        download.addEventListener('click', () => onDownload?.());

        // --- Vollbild
        const toggleFullscreen = async () => {
            if (!isVideo) return;
            try {
                if (document.fullscreenElement) await document.exitFullscreen();
                else await root.requestFullscreen();
            } catch { say('Vollbild konnte nicht geöffnet werden.'); }
        };
        const syncFullscreen = () => {
            if (!fullscreen) return;
            const active = document.fullscreenElement === root;
            fullscreen.innerHTML = this.icon(active ? 'fullscreenExit' : 'fullscreen');
            fullscreen.setAttribute('aria-label', active ? 'Vollbild beenden' : 'Vollbild');
            fullscreen.title = active ? 'Vollbild beenden' : 'Vollbild';
            root.classList.toggle('is-fullscreen', active);
        };
        document.addEventListener('fullscreenchange', syncFullscreen);

        // --- Zeitleiste
        let seeking = false;
        let lastSecond = -1;
        const render = () => {
            const total = media.duration;
            const known = Number.isFinite(total) && total > 0;
            if (!seeking) {
                const ratio = known ? media.currentTime / total : 0;
                seek.value = String(Math.round(ratio * 1000));
                seekWrap.style.setProperty('--progress', `${ratio * 100}%`);
            }
            const second = Math.floor(media.currentTime);
            if (second !== lastSecond) {
                lastSecond = second;
                current.textContent = this.formatTime(media.currentTime);
            }
            if (known && duration.dataset.total !== String(Math.floor(total))) {
                duration.dataset.total = String(Math.floor(total));
                duration.textContent = this.formatTime(total);
            }
        };
        const renderBuffered = () => {
            const total = media.duration;
            if (!Number.isFinite(total) || !total || !media.buffered.length) return;
            let end = 0;
            for (let i = 0; i < media.buffered.length; i++) {
                if (media.buffered.start(i) <= media.currentTime + 0.5) end = Math.max(end, media.buffered.end(i));
            }
            seekWrap.style.setProperty('--buffered', `${Math.min(100, end / total * 100)}%`);
        };
        seek.addEventListener('input', () => {
            seeking = true;
            seekWrap.style.setProperty('--progress', `${Number(seek.value) / 10}%`);
            if (Number.isFinite(media.duration)) media.currentTime = media.duration * Number(seek.value) / 1000;
            current.textContent = this.formatTime(media.duration * Number(seek.value) / 1000);
            wake();
        });
        seek.addEventListener('change', () => { seeking = false; render(); });
        seekWrap.addEventListener('pointermove', event => {
            if (!Number.isFinite(media.duration)) return;
            const box = seek.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (event.clientX - box.left) / Math.max(1, box.width)));
            seekTip.textContent = this.formatTime(ratio * media.duration);
            seekWrap.style.setProperty('--tip', `${ratio * 100}%`);
        });

        // --- Laufende Aktualisierung (Fortschritt + Audio-Visualizer) über den Render-Kern
        const taskName = `fenster-player:${windowId}`;
        const startLoop = () => {
            if (RenderKern.isActive(taskName)) return;
            RenderKern.run(taskName, (time, delta) => {
                if (player.closed) return false;
                // osu!: Hitsounds/Kiai laufen auch im versteckten Tab weiter, gezeichnet wird dann nicht.
                if (player.osu) this.tickOsu(player);
                let bars = false;
                if (!document.hidden) {
                    render();
                    if (canvas) {
                        bars = this.drawVisualizer(player, canvas, Math.min(0.1, delta || 1 / 60));
                        // Beim Wechsel 2D ↔ GPU tauscht das Astrie framework das Canvas-Element aus.
                        if (player.vizCanvas) canvas = player.vizCanvas;
                    }
                }
                // Nach Pause noch weiterlaufen, bis die Balken unten angekommen sind.
                return !media.paused || bars;
            }, { priority: 40, background: Boolean(player.osu) });
        };

        const renderState = () => {
            const playing = !media.paused && !media.ended;
            root.classList.toggle('is-playing', playing);
            root.classList.toggle('is-started', media.currentTime > 0 || playing);
            play.innerHTML = this.icon(playing ? 'pause' : 'play');
            play.setAttribute('aria-label', playing ? 'Pause' : 'Abspielen');
            play.title = playing ? 'Pause' : 'Abspielen';
            if (subline) subline.textContent = playing
                ? `${subline.dataset.base} · Wird wiedergegeben`
                : media.ended ? `${subline.dataset.base} · Beendet` : media.currentTime > 0 ? `${subline.dataset.base} · Pausiert` : subline.dataset.base;
            if (playing || canvas) startLoop();
            else render();
            wake();
        };
        media.addEventListener('play', () => {
            this.connect(player);
            // Zuletzt gestartetes osu!-Fenster bekommt die Hitsounds/Kiai.
            if (player.osu) this.osuOwner = player;
            renderState();
        });
        ['pause', 'ended'].forEach(name => media.addEventListener(name, () => {
            if (player.osu && this.osuOwner === player) Osu.pause();
            root.classList.remove('is-kiai');
        }));
        ['pause', 'ended', 'loadedmetadata', 'durationchange'].forEach(name => media.addEventListener(name, renderState));
        ['seeked', 'timeupdate'].forEach(name => media.addEventListener(name, () => { if (media.paused) render(); }));
        media.addEventListener('progress', renderBuffered);
        media.addEventListener('loadeddata', renderBuffered);
        media.addEventListener('error', () => say('Der Browser kann dieses Medienformat nicht wiedergeben.', true), { once: true });

        // --- Steuerleiste ausblenden, wenn die Maus still steht (nur Video)
        let idleTimer = 0;
        const canSleep = () => isVideo && !media.paused && !seeking
            && !chrome.matches(':hover') && !chrome.querySelector(':focus-visible');
        const sleep = () => {
            if (canSleep()) root.classList.add('is-idle');
            else if (isVideo && !media.paused) idleTimer = window.setTimeout(sleep, this.IDLE_MS);
        };
        const wake = () => {
            root.classList.remove('is-idle');
            window.clearTimeout(idleTimer);
            if (isVideo && !media.paused) idleTimer = window.setTimeout(sleep, this.IDLE_MS);
        };
        root.addEventListener('pointermove', wake, { passive: true });
        root.addEventListener('pointerdown', wake, { passive: true });
        root.addEventListener('focusin', wake);
        root.addEventListener('pointerleave', () => {
            window.clearTimeout(idleTimer);
            if (isVideo && !media.paused) idleTimer = window.setTimeout(sleep, 700);
        });

        // --- Tastatur (wenn der Player fokussiert ist)
        root.addEventListener('keydown', event => {
            const target = event.target;
            const inRange = target instanceof HTMLInputElement;
            const onButton = target instanceof HTMLButtonElement;
            const key = event.key.toLowerCase();
            let handled = true;
            if ((key === ' ' && !onButton) || key === 'k') { toggle(); showFlash(); }
            else if (key === 'arrowleft' && !inRange) skip(-5);
            else if (key === 'arrowright' && !inRange) skip(5);
            else if (key === 'j') skip(-10);
            else if (key === 'l') skip(10);
            else if (key === 'arrowup' && !inRange) { volume.value = String(Math.min(100, Number(volume.value) + 5)); volume.dispatchEvent(new Event('input')); }
            else if (key === 'arrowdown' && !inRange) { volume.value = String(Math.max(0, Number(volume.value) - 5)); volume.dispatchEvent(new Event('input')); }
            else if (key === 'm') mute.click();
            else if (key === 'f' && isVideo) toggleFullscreen();
            else handled = false;
            if (handled) event.preventDefault();
            wake();
        });

        // --- Aufräumen beim Schließen
        onClose?.(() => {
            player.closed = true;
            this.players.delete(player);
            if (player.osu) {
                if (this.osuOwner === player) {
                    Osu.stop();
                    this.osuOwner = null;
                }
                player.osu.maps.forEach(map => { if (map.coverUrl) URL.revokeObjectURL(map.coverUrl); });
            }
            RenderKern.stop(taskName);
            window.clearTimeout(idleTimer);
            window.clearTimeout(messageTimer);
            document.removeEventListener('fullscreenchange', syncFullscreen);
            media.pause();
            try {
                player.nodes?.source.disconnect();
                player.nodes?.gain.disconnect();
            } catch {}
            URL.revokeObjectURL(media.src);
            if (player.coverUrl) URL.revokeObjectURL(player.coverUrl);
        });

        player.renderVolume();
        this.applyVolume(player);
        render();
        renderState();
        this.connect(player);
        media.play().catch(() => say('Drücke auf Abspielen, um die Wiedergabe zu starten.'));
        return player;
    },

    // Eingebettetes Cover aus MP3-Dateien (gleiche Logik wie im Mediaplayer).
    async loadCover(entry) {
        try {
            if (!window.Mediaplayer?.extractEmbeddedCover) await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Mediaplayer.js');
            const file = entry.blob instanceof File ? entry.blob : new File([entry.blob], entry.name, { type: entry.blob?.type || '' });
            const cover = await window.Mediaplayer?.extractEmbeddedCover?.(file);
            return cover?.blob ? URL.createObjectURL(cover.blob) : null;
        } catch {
            return null;
        }
    },

    // ------------------------------------------------------------------ osu!

    osuOwner: null, // Fenster, das gerade Hitsounds/Kiai der osu!-Engine bekommt

    /**
     * Liest eine .osz (alle Schwierigkeiten) oder eine einzelne .osu (+ Dateien aus demselben Ordner).
     * @returns {Promise<{maps: Array<{beatmap, audio, background, file}>, files: Array<{name, blob}>}>}
     */
    async loadOsu(entry, siblings = []) {
        if (!window.Osu?.parseBeatmap) throw new Error('Die osu!-Engine ist nicht geladen.');
        const base = name => String(name || '').split(/[\\/]/).pop().toLowerCase();
        let files;
        let mapFiles;
        if (/\.osz$/i.test(entry.name)) {
            if (!window.Mediaplayer?.extractZip) await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Mediaplayer.js');
            const entries = await window.Mediaplayer.extractZip(entry.blob);
            files = entries.map(item => ({ name: item.name.split('/').pop(), blob: item.blob }));
            mapFiles = files.filter(file => /\.osu$/i.test(file.name));
        } else {
            files = [{ name: entry.name, blob: entry.blob }, ...siblings.filter(item => base(item.name) !== base(entry.name))];
            mapFiles = [files[0]];
        }
        if (!mapFiles.length) throw new Error('In der Datei steckt keine Beatmap (.osu).');
        const find = name => (name ? files.find(file => base(file.name) === base(name)) : null) || null;
        const maps = [];
        let missingAudio = '';
        for (const file of mapFiles) {
            try {
                const beatmap = Osu.parseBeatmap(await file.blob.text());
                const audio = find(beatmap.audioFilename);
                if (!audio) {
                    missingAudio = beatmap.audioFilename || 'unbekannt';
                    continue;
                }
                maps.push({ beatmap, audio, background: find(beatmap.backgroundFilename), file });
            } catch (error) {
                console.warn('[FensterPlayer] Beatmap konnte nicht gelesen werden:', file.name, error);
            }
        }
        if (!maps.length) {
            throw new Error(missingAudio
                ? `Die Audiodatei „${missingAudio}“ fehlt${/\.osz$/i.test(entry.name) ? ' im Archiv' : ' – sie muss im selben Ordner liegen'}.`
                : 'Die Beatmap konnte nicht gelesen werden.');
        }
        // Leichteste Schwierigkeit zuerst.
        maps.sort((a, b) => (a.beatmap.hitObjects.length - b.beatmap.hitObjects.length)
            || (a.beatmap.overallDifficulty - b.beatmap.overallDifficulty));
        return { maps, files };
    },

    selectMap(player, index) {
        const osu = player.osu;
        const map = osu?.maps[index];
        if (!map) return;
        const previous = osu.track ? osu.maps[osu.index] : null;
        osu.index = index;
        osu.track = { id: `fenster:${player.windowId}:${index}`, type: 'osu', title: map.beatmap.title, beatmap: map.beatmap, files: osu.files };
        const media = player.media;
        // Andere Audiodatei (selten bei Schwierigkeiten): Quelle wechseln, Position behalten.
        if (previous && previous.audio !== map.audio) {
            const time = media.currentTime;
            const playing = !media.paused;
            URL.revokeObjectURL(media.src);
            media.src = URL.createObjectURL(map.audio.blob);
            media.addEventListener('loadedmetadata', () => {
                media.currentTime = Math.min(time, media.duration || time);
                if (playing) media.play().catch(() => {});
            }, { once: true });
        }
        if (this.osuOwner === player) Osu.reset(osu.track, media.currentTime * 1000);
    },

    // Spielt der Mediaplayer selbst gerade eine Beatmap, hat er Vorrang.
    mediaplayerOwnsOsu() {
        const player = window.Mediaplayer;
        return Boolean(player?.audio && !player.audio.paused && player.tracks?.[player.currentIndex]?.type === 'osu');
    },

    tickOsu(player) {
        const root = player.root;
        const media = player.media;
        if (media.paused || this.osuOwner !== player || !window.Osu || !Osu.options().enabled || this.mediaplayerOwnsOsu()) {
            root.classList.remove('is-kiai');
            return;
        }
        const now = media.currentTime * 1000;
        const track = player.osu.track;
        Osu.tick(track, now);
        const kiai = Boolean(Osu.state.kiai);
        if (kiai === root.classList.contains('is-kiai')) return;
        if (kiai) {
            // Cover pulsiert im Takt der Beatmap.
            const point = Osu._stateAt(Osu.timelineFor(track.beatmap) || [{}], now);
            if (point.beatLength > 0) root.style.setProperty('--fp-beat', `${Math.round(point.beatLength)}ms`);
        }
        root.classList.toggle('is-kiai', kiai);
    },

    // ------------------------------------------------------------------ Visualizer (cava-artig)
    // Wie cava: logarithmische Bänder (30 Hz–16 kHz), Rauschunterdrückung (Integral),
    // Monstercat-Glättung zwischen Nachbarn, Autosens und Schwerkraft beim Fallen.
    // Bass/Mitten/Höhen, Autosens und Material You kommen aus den Visualizer-Einstellungen.
    CAVA: {
        minHz: 30,
        maxHz: 16000,
        integral: 0.77,   // Rauschunterdrückung (cava: noise_reduction)
        monstercat: 1.5,  // Nachbarn mitziehen; 0 = aus
        gravity: 1.6,     // wie schnell die Bars fallen
        barWidth: 7,      // px (CSS)
        gap: 2,
        maxBars: 96
    },

    vizConfig(player) {
        const now = performance.now();
        if (player.vizConfig && now - player.vizConfig.read < 1000) return player.vizConfig;
        const get = (key, fallback) => window.Nutzerspeicher?.getSetting?.(key, fallback) ?? fallback;
        const percent = key => Math.max(0, Math.min(200, Number(get(key, 100)) || 0)) / 100;
        const config = {
            read: now,
            autoSens: get('visualizerAutoSens', true) !== false,
            materialYou: get('visualizerMaterialYou', true) !== false,
            bass: percent('visualizerBass'),
            mid: percent('visualizerMid'),
            treble: percent('visualizerTreble')
        };
        const old = player.vizConfig;
        if (old && (old.bass !== config.bass || old.mid !== config.mid || old.treble !== config.treble)) player.cava = null;
        if (old && old.materialYou !== config.materialYou) player.vizColors = null;
        player.vizConfig = config;
        return config;
    },

    bandGain(config, frequency) {
        const smoothstep = (edge0, edge1, x) => {
            const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
            return t * t * (3 - 2 * t);
        };
        const octave = Math.log2(Math.max(1, frequency));
        const toMid = smoothstep(Math.log2(250) - 0.6, Math.log2(250) + 0.6, octave);
        const toTreble = smoothstep(Math.log2(4000) - 0.6, Math.log2(4000) + 0.6, octave);
        return config.bass * (1 - toMid) + config.mid * (toMid - toTreble) + config.treble * toTreble;
    },

    cavaState(player, count, config) {
        const analyser = player.nodes.analyser;
        const sampleRate = this.context.sampleRate;
        const previous = player.cava;
        if (previous && previous.count === count && previous.sampleRate === sampleRate) return previous;
        const binHz = sampleRate / analyser.fftSize;
        const binCount = analyser.frequencyBinCount;
        const maxHz = Math.min(this.CAVA.maxHz, sampleRate / 2);
        const ratio = maxHz / this.CAVA.minHz;
        const bars = [];
        for (let index = 0; index < count; index++) {
            const low = this.CAVA.minHz * ratio ** (index / count);
            const high = this.CAVA.minHz * ratio ** ((index + 1) / count);
            const center = Math.sqrt(low * high);
            const from = Math.min(binCount - 1, Math.floor(low / binHz));
            const to = Math.min(binCount - 1, Math.max(from, Math.ceil(high / binHz) - 1));
            bars.push({ from, to, exact: center / binHz, narrow: high - low < binHz, gain: this.bandGain(config, center) });
        }
        player.cava = {
            count, sampleRate, bars,
            spectrum: previous?.spectrum?.length === binCount ? previous.spectrum : new Float32Array(binCount),
            values: new Float32Array(count),
            mem: new Float32Array(count),
            heights: new Float32Array(count),
            peaks: new Float32Array(count),
            fall: new Float32Array(count),
            sens: previous?.sens ?? 1
        };
        return player.cava;
    },

    vizColors(player) {
        const config = player.vizConfig;
        if (player.vizColors && player.vizColorFrame++ < 60) return player.vizColors;
        player.vizColorFrame = 0;
        const fallback = ['#9dc9ee', '#bd82eb', '#e5a9cf'];
        if (!config?.materialYou) return (player.vizColors = fallback);
        const style = getComputedStyle(document.documentElement);
        const read = (name, value) => style.getPropertyValue(name).trim() || value;
        return (player.vizColors = [
            read('--material-you-tertiary', fallback[0]),
            read('--material-you-primary', fallback[1]),
            read('--material-you-secondary', fallback[2])
        ]);
    },

    // Zeichnet einen Frame; gibt true zurück, solange noch Bars sichtbar sind.
    drawVisualizer(player, canvas, delta = 1 / 60) {
        const dpr = window.devicePixelRatio || 1;
        const width = Math.round(canvas.clientWidth * dpr);
        const height = Math.round(canvas.clientHeight * dpr);
        if (!width || !height) return false;
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }
        // Web-Render „Astrie framework“: Balken auf der GPU, sonst 2D-Canvas wie bisher.
        const surface = window.AstrieRender
            ? AstrieRender.barCanvas(canvas)
            : { canvas, context: canvas.getContext('2d') };
        player.vizCanvas = surface.canvas;
        const layer = surface.layer || null;
        const context = surface.context;
        if (layer) layer.clear();
        else context?.clearRect(0, 0, width, height);
        if (!player.nodes || (!layer && !context)) return false;

        const config = this.vizConfig(player);
        const gap = Math.max(1, Math.round(this.CAVA.gap * dpr));
        const qualityCap = window.RenderQualitaet ? RenderQualitaet.profile().visualizerMaxBars : this.CAVA.maxBars;
        const count = Math.max(12, Math.min(this.CAVA.maxBars, qualityCap, Math.floor((width + gap) / (Math.round(this.CAVA.barWidth * dpr) + gap))));
        const cava = this.cavaState(player, count, config);
        const playing = !player.media.paused;
        const frames = delta * 60;
        const values = cava.values;

        // 1. Rohwerte aus dem Spektrum (Spitze im Band, schmale Bänder interpoliert).
        if (playing) {
            const analyser = player.nodes.analyser;
            analyser.getFloatFrequencyData(cava.spectrum);
            const minDb = analyser.minDecibels;
            const range = analyser.maxDecibels - minDb;
            const data = cava.spectrum;
            const normalize = decibels => (Number.isFinite(decibels) ? Math.max(0, (decibels - minDb) / range) : 0);
            for (let index = 0; index < count; index++) {
                const bar = cava.bars[index];
                let value;
                if (bar.narrow) {
                    const lower = Math.min(data.length - 2, Math.floor(bar.exact));
                    const mix = bar.exact - lower;
                    value = normalize(data[lower]) * (1 - mix) + normalize(data[lower + 1]) * mix;
                } else {
                    value = 0;
                    for (let bin = bar.from; bin <= bar.to; bin++) value = Math.max(value, normalize(data[bin]));
                }
                values[index] = value * bar.gain * cava.sens;
            }
        } else values.fill(0);

        // 2. Integral: gleitender Mittelwert gegen Flackern (bildratenunabhängig).
        const keep = Math.pow(this.CAVA.integral, frames);
        for (let index = 0; index < count; index++) {
            cava.mem[index] = cava.mem[index] * keep + values[index] * (1 - keep);
            values[index] = cava.mem[index];
        }

        // 3. Monstercat: jede Bar zieht ihre Nachbarn abklingend mit hoch (weiche Hügel statt Zacken).
        const monstercat = this.CAVA.monstercat;
        if (monstercat > 1) {
            for (let z = 0; z < count; z++) {
                let carry = values[z];
                for (let left = z - 1; left >= 0; left--) {
                    carry /= monstercat;
                    if (carry <= values[left]) break;
                    values[left] = carry;
                }
                carry = values[z];
                for (let right = z + 1; right < count; right++) {
                    carry /= monstercat;
                    if (carry <= values[right]) break;
                    values[right] = carry;
                }
            }
        }

        // 4. Autosens: anschlagen → leiser, sonst langsam wieder empfindlicher.
        let overshoot = false;
        let loudest = 0;
        for (let index = 0; index < count; index++) {
            if (values[index] > 1) overshoot = true;
            loudest = Math.max(loudest, values[index]);
        }
        if (config.autoSens && playing) {
            if (overshoot) cava.sens *= Math.pow(0.97, frames);
            else if (loudest > 0.05) cava.sens *= Math.pow(1.002, frames);
            cava.sens = Math.max(0.1, Math.min(3, cava.sens));
        } else if (!config.autoSens) cava.sens = 1;

        // 5. Schwerkraft (wie cava): sofort hoch, beim Fallen immer schneller.
        let tallest = 0;
        for (let index = 0; index < count; index++) {
            const value = Math.min(1, values[index]);
            if (value >= cava.heights[index]) {
                cava.heights[index] = value;
                cava.peaks[index] = value;
                cava.fall[index] = 0;
            } else {
                cava.fall[index] += 0.028 * frames;
                const fallen = cava.peaks[index] * (1 - cava.fall[index] * cava.fall[index] * this.CAVA.gravity);
                cava.heights[index] = Math.max(value, fallen, 0);
            }
            tallest = Math.max(tallest, cava.heights[index]);
        }

        // 6. Zeichnen: Verlauf von unten nach oben (Material You oder Standardfarben).
        if (tallest < 0.002) return false;
        const colors = this.vizColors(player);
        if (layer) {
            layer.draw({
                width, height, count, gap,
                barWidth: Math.max(1, (width - gap * (count - 1)) / count),
                thickness: height,
                length: width,
                heights: cava.heights,
                minHeight: 1,
                colors,
                axis: 'thickness'
            });
            return true;
        }
        const gradient = context.createLinearGradient(0, height, 0, 0);
        colors.forEach((color, index) => gradient.addColorStop(index / (colors.length - 1), color));
        context.fillStyle = gradient;
        const barWidth = Math.max(1, (width - gap * (count - 1)) / count);
        for (let index = 0; index < count; index++) {
            const barHeight = Math.round(cava.heights[index] * height);
            if (barHeight < 1) continue;
            context.fillRect(Math.round(index * (barWidth + gap)), height - barHeight, Math.max(1, Math.round(barWidth)), barHeight);
        }
        return true;
    }
};

window.FensterPlayer = FensterPlayer;
