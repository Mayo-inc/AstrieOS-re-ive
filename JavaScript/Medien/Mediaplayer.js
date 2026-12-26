const Mediaplayer = {
    DB_NAME: 'astrieos_mediaplayer',
    DB_STORE: 'tracks',
    DB_SKIN_STORE: 'osu-skins',
    DB_VERSION: 2,
    dbPromise: null,
    tracks: [],
    currentIndex: -1,
    audio: document.createElement('video'),
    objectUrls: new Map(),
    bound: false,
    audioEventsBound: false,
    initListenersBound: false,
    libraryReady: null,
    seekDragging: false,
    fadingPlayers: new Set(),
    audioContext: null,
    analyser: null,
    gainNode: null,
    crossfadeGeneration: 0,
    crossfadeActive: false,
    crossfadeStartVolume: 0,
    crossfadeOutgoingStart: 0,
    backgroundVolumeFactor: 0,
    backgroundFadeGeneration: 0,
    autoCrossfadeTriggered: false,
    visualizerSizes: new WeakMap(),
    visualizerResizeObserver: null,
    fadeTaskIds: 0,
    visualizerConfig: null,
    visualizerState: { sens: 1, heights: new Map(), bins: new Map(), colors: null, colorFrame: 0, lastTime: 0 },
    VISUALIZER_DESKTOP_SIDES: {
        bottom: ['bottom'],
        top: ['top'],
        left: ['left'],
        right: ['right'],
        'top-bottom': ['top', 'bottom'],
        'left-right': ['left', 'right']
    },
    titleResizeObserver: null,
    coverArtUrl: '',
    gameplayHandled: new Set(),
    gameplayElements: new Map(),
    gameplaySliderPaths: new Map(),
    activeGameplaySliders: new Set(),
    gameplayCursor: null,
    gameplaySliderBalls: new Map(),
    gameplayWindowIndex: 0,
    gameplayHitAt: new Map(),       // GPU-Weg: Index → Zeitpunkt des Treffers (für das Aufploppen)
    gameplayStamps: new WeakMap(),  // GPU-Weg: Slider → Stempel-Punkte entlang der Bahn
    gameplayAtlas: null,
    wallpaperRestoreState: null,
    wallpaperSyncId: 0,
    skins: [],
    skinsLoaded: false,
    skinLoadPromise: null,
    activeSkin: null,
    skinObjectUrls: new Map(),
    skinNumberFonts: new Map(),
    _comboNumbers: new WeakMap(),
    storyboard: null,
    storyboardToken: 0,

    init() {
        const attach = () => {
            const root = document.querySelector('.Mediaplayer-placeholder');
            if (!root) return;
            if (!this.bound) {
                this.bound = true;
                this.audio.preload = 'metadata';
                this.audio.dataset.musicPlayer = 'true';
                this.audio.hidden = true;
                this.audio.playsInline = true;
                this.updateVolume();
                this.applyGameplayHintergrund();
                document.body.appendChild(this.audio);
                this.libraryReady = this.loadLibrary();
            }
            this.bindPlayerControls(root);
            this.attachSettingsControls();
            this.watchTitleSize();
        };
        attach();
        if (!this.initListenersBound) {
            this.initListenersBound = true;
            document.addEventListener('mediaplayer-template-ready', attach);
            document.addEventListener('settings-template-ready', () => this.attachSettingsControls());
        }
    },

    openDB() {
        if (this.dbPromise) return this.dbPromise;
        this.dbPromise = new Promise((resolve, reject) => {
            const request = indexedDB.open(this.DB_NAME, this.DB_VERSION);
            request.onupgradeneeded = () => {
                const database = request.result;
                if (!database.objectStoreNames.contains(this.DB_STORE)) {
                    database.createObjectStore(this.DB_STORE, { keyPath: 'id' });
                }
                if (!database.objectStoreNames.contains(this.DB_SKIN_STORE)) {
                    database.createObjectStore(this.DB_SKIN_STORE, { keyPath: 'id' });
                }
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
        return this.dbPromise;
    },

    async closeDB() {
        this.audio.pause();
        this.stopGameplayLoop();
        this.cancelCrossfade();
        this.stopFadeOutPlayers();
        const databasePromise = this.dbPromise;
        this.dbPromise = null;
        if (databasePromise) {
            try { (await databasePromise).close(); } catch {}
        }
        for (const url of this.objectUrls.values()) URL.revokeObjectURL(url);
        this.objectUrls.clear();
        for (const url of this.skinObjectUrls.values()) URL.revokeObjectURL(url);
        this.skinObjectUrls.clear();
        this.skinNumberFonts.clear();
    },

    async storeTrack(track) {
        const db = await this.openDB();
        await new Promise((resolve, reject) => {
            const request = db.transaction(this.DB_STORE, 'readwrite').objectStore(this.DB_STORE).put(track);
            request.onsuccess = resolve;
            request.onerror = () => reject(request.error);
        });
    },

    async storeOsuSkin(skin) {
        const db = await this.openDB();
        await new Promise((resolve, reject) => {
            const request = db.transaction(this.DB_SKIN_STORE, 'readwrite').objectStore(this.DB_SKIN_STORE).put(skin);
            request.onsuccess = resolve;
            request.onerror = () => reject(request.error);
        });
    },

    async readOsuSkins() {
        const db = await this.openDB();
        return new Promise((resolve, reject) => {
            const request = db.transaction(this.DB_SKIN_STORE).objectStore(this.DB_SKIN_STORE).getAll();
            request.onsuccess = () => resolve(request.result || []);
            request.onerror = () => reject(request.error);
        });
    },

    async deleteOsuSkin(id) {
        const db = await this.openDB();
        await new Promise((resolve, reject) => {
            const request = db.transaction(this.DB_SKIN_STORE, 'readwrite').objectStore(this.DB_SKIN_STORE).delete(id);
            request.onsuccess = resolve;
            request.onerror = () => reject(request.error);
        });
    },

    async loadLibrary() {
        try {
            const db = await this.openDB();
            this.tracks = await new Promise((resolve, reject) => {
                const request = db.transaction(this.DB_STORE).objectStore(this.DB_STORE).getAll();
                request.onsuccess = () => resolve(request.result || []);
                request.onerror = () => reject(request.error);
            });
            this.tracks.sort((a, b) => a.addedAt - b.addedAt);
            this.renderPlaylist();
            const lastId = Nutzerspeicher.getSetting('mediaplayerCurrentTrack');
            const index = this.tracks.findIndex(track => track.id === lastId);
            if (index >= 0) this.select(index, false);
        } catch (error) {
            console.error('[Mediaplayer] Musikbibliothek konnte nicht geladen werden:', error);
            this.setStatus('Lokaler Musik-Speicher ist nicht verfügbar.');
        }
    },

    bindPlayerControls(root = document.querySelector('.Mediaplayer-placeholder')) {
        if (!root || root.dataset.playerControlsBound) return;
        root.dataset.playerControlsBound = 'true';
        root.querySelector('[data-player-upload]')?.addEventListener('change', event => this.importFiles([...event.target.files]));
        root.querySelector('[data-player-previous]')?.addEventListener('click', () => (window.MusikExtras ? window.MusikExtras.zurueck() : this.step(-1)));
        root.querySelector('[data-player-next]')?.addEventListener('click', () => this.step(1));
        root.querySelector('[data-player-toggle]')?.addEventListener('click', () => this.togglePlayback());
        root.querySelector('[data-player-shuffle]')?.addEventListener('click', event => {
            const enabled = event.currentTarget.getAttribute('aria-pressed') !== 'true';
            event.currentTarget.setAttribute('aria-pressed', String(enabled));
            Nutzerspeicher.setSetting('mediaplayerShuffle', enabled);
        });
        const seek = root.querySelector('[data-player-seek]');
        seek?.addEventListener('input', () => {
            this.seekDragging = true;
            if (Number.isFinite(this.audio.duration)) this.audio.currentTime = this.audio.duration * Number(seek.value) / 1000;
            this.renderTime();
            this.syncCoverPlayback(!this.audio.paused);
        });
        seek?.addEventListener('change', () => { this.seekDragging = false; });
        if (this.audioEventsBound) return;
        this.audioEventsBound = true;
        this.audio.addEventListener('timeupdate', () => {
            const activeSeek = document.querySelector('[data-player-seek]');
            if (!this.seekDragging && Number.isFinite(this.audio.duration)) {
                if (activeSeek) activeSeek.value = String(Math.round(this.audio.currentTime / this.audio.duration * 1000));
            }
            this.renderTime();
            this.maybeAutoCrossfade();
            this.syncCoverPlayback(!this.audio.paused);
            this.drawVisualizer();
        });
        this.audio.addEventListener('ended', () => {
            this.gameplayHandled.clear();
            this.gameplayElements.clear();
            this.gameplaySliderPaths.clear();
            this.gameplaySliderBalls.clear();
            this.gameplayWindowIndex = 0;
            this.activeGameplaySliders.clear();
            document.querySelector('.Mediaplayer-gameplay')?.replaceChildren();
            this.step(1, null, true);
        });
        // Einstellungen → osu! → Standard-Skin gewechselt
        window.addEventListener('astrie-standard-skin', () => {
            this._gameplayNeuAufbauen();
            this.renderOsuSkins();
        });
        this.audio.addEventListener('seeking', () => {
            this.gameplayHandled.clear();
            this.gameplayElements.clear();
            this.gameplaySliderPaths.clear();
            this.gameplaySliderBalls.clear();
            this.gameplayWindowIndex = 0;
            this.activeGameplaySliders.clear();
            document.querySelector('.Mediaplayer-gameplay')?.replaceChildren();
            const track = this.tracks[this.currentIndex];
            if (track?.type === 'osu') Osu.seek(track, this.audio.currentTime * 1000);
        });
        this.audio.addEventListener('play', () => {
            this.renderPlayButton(true);
            this.syncCoverPlayback(true);
            this.startGameplayLoop();
            // Immer über Web Audio laufen (auch ohne Visualizer), damit z. B. der Popup-Dämpfer greift.
            this.ensureAudioGraph()
                .then(() => { if (Nutzerspeicher.getSetting('visualizerEnabled', false)) this.drawVisualizer(); })
                .catch(error => console.warn('[Mediaplayer] Web Audio nicht verfügbar:', error));
        });
        this.audio.addEventListener('pause', () => {
            this.renderPlayButton(false);
            this.syncCoverPlayback(false);
            this.stopGameplayLoop();
            Osu.pause();
        });
        this.audio.addEventListener('error', () => this.setStatus('Diese Audiodatei kann der Browser nicht abspielen.'));
        this.backgroundVolumeFactor = document.hidden ? 1 : 0;
        document.addEventListener('visibilitychange', () => this.setBackgroundDuck(document.hidden));
        window.addEventListener('blur', () => this.setBackgroundDuck(true));
        window.addEventListener('focus', () => this.setBackgroundDuck(document.hidden));
    },

    /** Nach der Endung zuerst: .ogx (Ogg mit Opus darin) meldet der Browser als Video oder gar nicht. */
    istTon(file) { return file.type.startsWith('audio/') || /\.(mp3|ogg|oga|ogx|wav|m4a|m4b|aac|flac|opus|weba)$/i.test(file.name); },

    async importFiles(files, optionen = {}) {
        const input = document.querySelector('[data-player-upload]');
        if (input) input.value = '';
        if (!files.length) return;

        // Der Browser (osu! Beatmaps) zeigt seinen eigenen Fortschritt.
        if (!optionen.leise) window.ReleaseNotifications?.notify(
            'Medien-Upload gestartet',
            `${files.length} ${files.length === 1 ? 'Datei wird' : 'Dateien werden'} in deine Mediathek importiert …`,
            'notification-default'
        );

        let added = 0;
        let failed = 0;
        try {
            const fileMap = new Map(files.map(file => [file.name.toLowerCase(), file]));
            const beatmaps = files.filter(file => file.name.toLowerCase().endsWith('.osu'));
            const archives = files.filter(file => file.name.toLowerCase().endsWith('.osz'));
            const beatmapAudioNames = new Set();
            const coverFiles = files.filter(file => !this.istTon(file)).filter(file => file.type.startsWith('image/') || file.type.startsWith('video/') || /\.(png|jpe?g|webp|gif|apng|mp4|webm|mov)$/i.test(file.name));

            for (const mapFile of beatmaps) {
                try {
                    const metadata = Osu.parseBeatmap(await mapFile.text());
                    if (metadata.audioFilename) beatmapAudioNames.add(metadata.audioFilename.split('/').pop().toLowerCase());
                    const audioFile = fileMap.get(metadata.audioFilename.toLowerCase()) || files.find(file => file.name.toLowerCase().split('/').pop() === metadata.audioFilename.split('/').pop().toLowerCase());
                    if (audioFile) {
                        await this.addTrack(audioFile, { title: metadata.title || audioFile.name, artist: metadata.artist, beatmap: metadata, files });
                        added++;
                    } else {
                        failed++;
                        this.setStatus(`Beatmap-Audio nicht mit ausgewählt: ${metadata.audioFilename}`);
                    }
                } catch (error) {
                    failed++;
                    console.warn('[Mediaplayer] Beatmap konnte nicht gelesen werden:', error);
                }
            }

            for (const archive of archives) {
                try {
                    const entries = await this.extractZip(archive);
                    const mapEntry = entries.find(entry => entry.name.toLowerCase().endsWith('.osu'));
                    if (!mapEntry) {
                        failed++;
                        continue;
                    }
                    const metadata = Osu.parseBeatmap(await mapEntry.blob.text());
                    if (metadata.audioFilename) beatmapAudioNames.add(metadata.audioFilename.split('/').pop().toLowerCase());
                    const audioEntry = entries.find(entry => entry.name.toLowerCase().split('/').pop() === metadata.audioFilename.trim().split(/[\\/]/).pop().toLowerCase());
                    if (audioEntry) {
                        await this.addTrack(audioEntry.blob, { title: metadata.title || metadata.audioFilename, artist: metadata.artist, beatmap: metadata, files: entries.map(entry => entry.file) });
                        added++;
                    } else failed++;
                } catch (error) {
                    failed++;
                    this.importFehler = error; // für die Hülle (Nativ.js, osuImport)
                    console.error('[Mediaplayer] .osz konnte nicht entpackt werden:', error);
                    this.setStatus('Diese .osz-Datei konnte nicht entpackt werden.');
                }
            }

            for (const file of files.filter(file => this.istTon(file))) {
                if (beatmapAudioNames.has(file.name.toLowerCase())) continue;
                await this.addTrack(file, { title: file.name.replace(/\.[^.]+$/, ''), artist: 'Lokale Datei', files: [...coverFiles, ...files.filter(f => /\.lrc$/i.test(f.name) && f.name.replace(/\.[^.]+$/, '').toLowerCase() === file.name.replace(/\.[^.]+$/, '').toLowerCase())] });       // Liedtext mit gleichem Namen (Lyrics.js)
                added++;
            }
            const containsAudio = files.some(file => this.istTon(file));
            if (!containsAudio && !beatmaps.length && !archives.length) {
                for (const file of files.filter(file => file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name))) {
                    await this.addTrack(file, { title: file.name.replace(/\.[^.]+$/, ''), artist: 'Lokales Video', type: 'video', files: [file] });
                    added++;
                }
            }
            this.renderPlaylist();
            this.setStatus(added ? `${added} Titel zur Bibliothek hinzugefügt.` : 'Keine unterstützten Audiodateien gefunden.');
            if (added && this.currentIndex < 0 && !optionen.leise) this.select(0, true);

            if (optionen.leise) {
                // Der Aufrufer meldet selbst, ob es geklappt hat.
            } else if (added && failed) {
                window.ReleaseNotifications?.notify(
                    'Upload teilweise fertig',
                    `${added} ${added === 1 ? 'Medium wurde' : 'Medien wurden'} hinzugefügt; einige Dateien konnten nicht importiert werden.`,
                    'notification-error'
                );
            } else if (added) {
                window.ReleaseNotifications?.notify(
                    'Upload fertig! :D',
                    `${added} ${added === 1 ? 'Medium wurde' : 'Medien wurden'} in deine Mediathek übernommen.`,
                    'notification-done'
                );
            } else {
                window.ReleaseNotifications?.notify(
                    failed ? 'Upload fehlgeschlagen' : 'Keine Medien erkannt',
                    failed ? 'Die ausgewählten Dateien konnten nicht importiert werden.' : 'Wähle unterstützte Audio-, Video- oder osu!-Dateien aus.',
                    failed ? 'notification-error' : 'notification-cancel'
                );
            }
        } catch (error) {
            this.importFehler = error; // für die Hülle (Nativ.js)
            console.error('[Mediaplayer] Medienimport fehlgeschlagen:', error);
            this.setStatus('Medien konnten nicht vollständig importiert werden.');
            window.ReleaseNotifications?.notify(
                added ? 'Upload teilweise fertig' : 'Upload fehlgeschlagen',
                added
                    ? `${added} ${added === 1 ? 'Medium wurde' : 'Medien wurden'} übernommen; der Import wurde vorzeitig beendet.`
                    : 'Die ausgewählten Dateien konnten nicht in die Mediathek übernommen werden.',
                'notification-error'
            );
        }
    },

    async extractZip(file) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const view = new DataView(bytes.buffer);
        let end = -1;
        for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65558); i--) {
            if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
        }
        if (end < 0) throw new Error('ZIP directory not found');
        const count = view.getUint16(end + 10, true);
        let cursor = view.getUint32(end + 16, true);
        const entries = [];
        for (let i = 0; i < count; i++) {
            if (view.getUint32(cursor, true) !== 0x02014b50) break;
            const method = view.getUint16(cursor + 10, true);
            const compressedSize = view.getUint32(cursor + 20, true);
            const nameLength = view.getUint16(cursor + 28, true);
            const extraLength = view.getUint16(cursor + 30, true);
            const commentLength = view.getUint16(cursor + 32, true);
            const localOffset = view.getUint32(cursor + 42, true);
            const name = new TextDecoder().decode(bytes.slice(cursor + 46, cursor + 46 + nameLength));
            const localNameLength = view.getUint16(localOffset + 26, true);
            const localExtraLength = view.getUint16(localOffset + 28, true);
            const dataStart = localOffset + 30 + localNameLength + localExtraLength;
            let data = bytes.slice(dataStart, dataStart + compressedSize);
            if (method === 8) {
                if (typeof DecompressionStream === 'undefined') throw new Error('Deflate decompression unavailable');
                const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
                data = new Uint8Array(await new Response(stream).arrayBuffer());
            } else if (method !== 0) {
                cursor += 46 + nameLength + extraLength + commentLength;
                continue;
            }
            const blob = new Blob([data]);
            // Bilder behalten ihren Ordner: Im Storyboard gibt es oft „lyrics/1.png“ und „sb/1.png“ zugleich
            entries.push({ name, blob, file: new File([blob], /\.(png|jpe?g)$/i.test(name) ? name.replace(/\\/g, '/') : name.split('/').pop()) });
            cursor += 46 + nameLength + extraLength + commentLength;
        }
        return entries;
    },

    async addTrack(file, details = {}) {
        if (/\.(og[gax]|opus)$/i.test(file.name || '') && !file.type.startsWith('audio/')) file = new File([file], file.name, { type: 'audio/ogg', lastModified: file.lastModified });
        // Titel, Künstler, Album und Cover stehen oft in der Datei, auch bei Opus, Ogg, FLAC und M4A.
        const angaben = details.beatmap || details.type === 'video' ? {} : await window.Lyrics?.dateiAngaben(file, { mitBild: true }) || {};
        const assets = details.files ? details.files.map(asset => ({ name: asset.name, type: asset.type || '', blob: asset })) : [];
        if (!assets.some(asset => /\.(png|jpe?g|webp|gif|apng)$/i.test(asset.name))) {
            const embeddedCover = angaben.bild ? { name: `embedded-cover.${angaben.bild.type.split('/')[1]}`, type: angaben.bild.type, blob: angaben.bild } : await this.extractEmbeddedCover(file);
            if (embeddedCover) assets.push(embeddedCover);
        }
        const track = {
            id: crypto.randomUUID(),
            title: angaben.titel?.slice(0, 300) || details.title || file.name,
            artist: angaben.kuenstler?.slice(0, 300) || details.artist || 'Unbekannt',
            album: angaben.album?.slice(0, 300) || '',
            type: details.beatmap ? 'osu' : (details.type || 'audio'),
            beatmap: details.beatmap || null,
            blob: file,
            files: assets,
            addedAt: Date.now()
        };
        await this.storeTrack(track);
        this.tracks.push(track);
    },

    async extractEmbeddedCover(file) {
        if (!/\.mp3$/i.test(file.name)) return null;
        const header = new Uint8Array(await file.slice(0, 10).arrayBuffer());
        if (header.length < 10 || String.fromCharCode(...header.slice(0, 3)) !== 'ID3') return null;
        const version = header[3];
        const tagSize = (header[6] & 0x7f) * 0x200000 + (header[7] & 0x7f) * 0x4000 + (header[8] & 0x7f) * 0x80 + (header[9] & 0x7f);
        const bytes = new Uint8Array(await file.slice(10, 10 + tagSize).arrayBuffer());
        for (let offset = 0; offset + 10 < bytes.length;) {
            const id = String.fromCharCode(...bytes.slice(offset, offset + 4));
            if (!/^[A-Z0-9]{4}$/.test(id)) break;
            const sizeBytes = bytes.slice(offset + 4, offset + 8);
            const size = version >= 4
                ? ((sizeBytes[0] & 0x7f) << 21) | ((sizeBytes[1] & 0x7f) << 14) | ((sizeBytes[2] & 0x7f) << 7) | (sizeBytes[3] & 0x7f)
                : new DataView(sizeBytes.buffer, sizeBytes.byteOffset, 4).getUint32(0, false);
            const start = offset + 10;
            const frame = bytes.slice(start, start + size);
            if (id === 'APIC' && frame.length > 5) {
                const encoding = frame[0];
                let cursor = 1;
                while (cursor < frame.length && frame[cursor] !== 0) cursor++;
                const mime = new TextDecoder().decode(frame.slice(1, cursor)) || 'image/jpeg';
                cursor += 2; // MIME terminator plus picture type.
                if (encoding === 1 || encoding === 2) {
                    while (cursor + 1 < frame.length && (frame[cursor] !== 0 || frame[cursor + 1] !== 0)) cursor += 2;
                    cursor += 2;
                } else {
                    while (cursor < frame.length && frame[cursor] !== 0) cursor++;
                    cursor++;
                }
                const image = new Blob([frame.slice(cursor)], { type: mime });
                if (image.size) return { name: `embedded-cover.${mime.split('/')[1] || 'jpg'}`, type: mime, blob: image };
            }
            if (!size) break;
            offset = start + size;
        }
        return null;
    },

    /** Sieht man das Cover gerade? Im Panel (Handy, Big Screen) oder in der Musik-App, die es sich ausleiht. */
    coverSichtbar() { return Boolean(document.querySelector('.Mediaplayer-placeholder.Open, .Mu-ausgeliehen .Mediaplayer-cover')); },

    renderPlaylist() {
        window.dispatchEvent(new CustomEvent('astrie-musik', { detail: { art: 'bibliothek' } }));
        const list = document.querySelector('.Mediaplayer-box-scroll');
        if (!list) return;
        list.replaceChildren();
        if (!this.tracks.length) {
            const empty = document.createElement('p');
            empty.className = 'Mediaplayer-playlist-empty';
            empty.textContent = 'Noch keine Musik in der Playlist.';
            list.append(empty);
            return;
        }
        this.tracks.forEach((track, index) => {
            const row = document.createElement('div');
            row.className = 'Mediaplayer-btn';
            row.dataset.trackId = track.id;
            row.setAttribute('aria-current', String(index === this.currentIndex));
            const title = document.createElement('span');
            title.className = 'Mediaplayer-btn-title';
            title.textContent = track.title;
            const artist = document.createElement('span');
            artist.className = 'Mediaplayer-btn-artour';
            artist.textContent = `${track.artist || 'Unbekannt'}${track.type === 'osu' ? ' · osu!' : ''}`;
            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'Mediaplayer-btn-nuke';
            remove.setAttribute('aria-label', `„${track.title}“ aus der Bibliothek löschen`);
            const removeIcon = document.createElement('img');
            removeIcon.src = '/Res/Bild/Icon/Mediaplayer/delete_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg';
            removeIcon.alt = '';
            remove.appendChild(removeIcon);
            remove.addEventListener('click', event => {
                event.stopPropagation();
                this.removeTrack(track.id);
            });
            row.append(title, artist, remove);
            row.addEventListener('click', () => this.select(index, true));
            list.appendChild(row);
        });
    },

    // Beim Songwechsel nur die Markierung umsetzen statt die ganze Playlist neu zu bauen.
    whenIdle(task, timeout = 1500) {
        return new Promise(resolve => {
            const run = () => resolve(task());
            if (typeof requestIdleCallback === 'function') requestIdleCallback(run, { timeout });
            else window.setTimeout(run, 200);
        });
    },

    markCurrentInPlaylist() {
        const list = document.querySelector('.Mediaplayer-box-scroll');
        const rows = list ? [...list.querySelectorAll('.Mediaplayer-btn[data-track-id]')] : [];
        const matches = rows.length === this.tracks.length && rows.every((row, index) => row.dataset.trackId === this.tracks[index].id);
        if (!matches) return this.renderPlaylist();
        // Nur wo sich etwas ändert: Jedes Attribut weckt die Beobachter der Oberfläche.
        rows.forEach((row, index) => { const ist = String(index === this.currentIndex); if (row.getAttribute('aria-current') !== ist) row.setAttribute('aria-current', ist); });
    },

    select(index, play = false, requestedCrossfadeSeconds = null) {
        if (!this.tracks.length) return;
        const wasPlaying = !this.audio.paused;
        const configuredCrossfade = Math.max(1, Math.min(15, Number(Nutzerspeicher.getSetting('crossfadeSeconds', 8)) || 8));
        const crossfadeSeconds = Nutzerspeicher.getSetting('crossfadeEnabled', false)
            ? Math.max(0, Math.min(15, requestedCrossfadeSeconds ?? configuredCrossfade))
            : 0;
        this.stopFadeOutPlayers();
        const previousAudio = play && wasPlaying && crossfadeSeconds > 0
            ? this.fadePreviousAudio()
            : Promise.resolve(null);
        this.cancelCrossfade();
        this.autoCrossfadeTriggered = false;
        this.currentIndex = (index + this.tracks.length) % this.tracks.length;
        const track = this.tracks[this.currentIndex];
        let url = this.objectUrls.get(track.id);
        if (!url) {
            url = URL.createObjectURL(track.blob);
            this.objectUrls.set(track.id, url);
        }
        this.audio.src = url;
        this.updateVolume();
        document.querySelector('.Mediaplayer-title').textContent = track.title;
        this.updateTitleScroll();
        document.getElementById('Mediaplayer-arthur-id').textContent = track.artist || 'Unbekannt';
        Nutzerspeicher.setSetting('mediaplayerCurrentTrack', track.id);
        // Für Mods (Ereignis „titel“) und andere Apps
        window.dispatchEvent(new CustomEvent('astrie-titel', { detail: { titel: track.title || '', kuenstler: track.artist || '', beatmap: track.type === 'osu' } }));
        this.markCurrentInPlaylist();
        const coverSnapshot = play && wasPlaying && crossfadeSeconds > 0 ? this.snapshotCover() : null;
        this.renderCover(track);
        if (coverSnapshot) this.fadeOutCoverSnapshot(coverSnapshot, Math.min(4, Math.max(0.6, crossfadeSeconds / 2)));
        this.gameplayHandled.clear();
        this.gameplayElements.clear();
        this.gameplaySliderPaths.clear();
        this.gameplaySliderBalls.clear();
        this.gameplayWindowIndex = 0;
        this.activeGameplaySliders.clear();
        document.querySelector('.Mediaplayer-gameplay')?.replaceChildren();
        this.renderBeatmapGameplay();
        this.syncBeatmapWallpaper();
        if (!this.audio.paused) this.startGameplayLoop();
        if (track.type === 'osu') {
            Osu.reset(track, this.audio.currentTime * 1000);
            // Ältere Imports haben noch keine Kiai-/Timing-Daten: im Hintergrund neu einlesen.
            this.whenIdle(() => Osu.upgradeTrack(track)).then(upgraded => {
                if (!upgraded || this.tracks[this.currentIndex] !== track) return;
                Osu.reset(track, this.audio.currentTime * 1000);
                this.gameplayHandled.clear();
                this.gameplayElements.clear();
                this.gameplaySliderPaths.clear();
                this.gameplaySliderBalls.clear();
                this.gameplayWindowIndex = 0;
                this.activeGameplaySliders.clear();
                document.querySelector('.Mediaplayer-gameplay')?.replaceChildren();
                this.renderBeatmapGameplay();
            });
        } else {
            Osu.stop();
        }
        if (play) {
            this.setAudioVolume(this.audio, crossfadeSeconds > 0 ? 0 : this.effectiveTargetVolume());
            this.audio.play().then(() => {
                if (crossfadeSeconds > 0) {
                    previousAudio.then(previous => {
                        if (!Nutzerspeicher.getSetting('crossfadeEnabled', false)) {
                            if (previous) this.stopFadeOutPlayer(previous);
                            this.setAudioVolume(this.audio, this.effectiveTargetVolume());
                        } else if (previous && !this.audio.paused) this.crossfadePlayers(previous, crossfadeSeconds);
                        else this.fadeAudio(this.audio, () => this.effectiveTargetVolume(), crossfadeSeconds);
                    });
                }
            }).catch(error => this.setStatus(`Wiedergabe konnte nicht gestartet werden: ${error.message}`));
        }
    },

    maybeAutoCrossfade() {
        if (this.autoCrossfadeTriggered || this.tracks.length < 2 || this.audio.paused) return;
        if (!Nutzerspeicher.getSetting('crossfadeEnabled', false) || window.MusikExtras?.ohneUebergang()) return;
        const configured = Math.max(1, Math.min(15, Number(Nutzerspeicher.getSetting('crossfadeSeconds', 8)) || 8));
        const duration = this.audio.duration;
        if (!configured || !Number.isFinite(duration) || duration <= 0) return;
        const transition = Math.min(configured, duration * 0.4);
        if (duration - this.audio.currentTime > transition) return;
        this.autoCrossfadeTriggered = true;
        this.step(1, transition, true);
    },

    applyBeatmap(track) {
        const options = Nutzerspeicher.getSetting('osuOptions', {});
        const master = options.enabled === true;
        const auto = master && options.autoEffects === true;
        const files = track.files || [];
        const videoFilename = track.beatmap?.videoFilename;
        const cover = document.querySelector('.cover-overlay');
        document.querySelector('.Mediaplayer-beatmap-video')?.remove();
        if (!master) return;
        if ((options.video || auto) && videoFilename) {
            const file = files.find(item => item.name.toLowerCase().split('/').pop() === videoFilename.split('/').pop().toLowerCase());
            if (file && cover) {
                const video = document.createElement('video');
                video.className = 'Mediaplayer-beatmap-video';
                video.src = this.assetUrl(track, file);
                video.autoplay = true;
                video.loop = true;
                video.muted = true;
                video.playsInline = true;
                cover.prepend(video);
                this.syncCoverPlayback(!this.audio.paused);
            }
        }
        if ((options.storyboard || auto) && track.beatmap?.backgroundFilename) {
            const file = files.find(item => item.name.toLowerCase().split('/').pop() === track.beatmap.backgroundFilename.split('/').pop().toLowerCase());
            const image = document.querySelector('.cover-center');
            if (file && image) image.src = this.assetUrl(track, file);
        }
    },

    assetUrl(track, asset) {
        const key = `${track.id}:${asset.name}`;
        if (!this.objectUrls.has(key)) this.objectUrls.set(key, URL.createObjectURL(asset.blob || asset));
        return this.objectUrls.get(key);
    },

    renderCover(track) {
        this.clearBeatmapVisuals();
        const image = document.querySelector('.cover-center');
        const files = track.files || [];
        let cover = null;
        if (track.type === 'osu' && track.beatmap?.backgroundFilename) {
            cover = files.find(asset => asset.name.toLowerCase().split('/').pop() === track.beatmap.backgroundFilename.split('/').pop().toLowerCase());
        }
        if (!cover) cover = files.find(asset => /\.(png|jpe?g|webp|gif|apng)$/i.test(asset.name));
        const videoCover = track.type !== 'osu' && files.find(asset => /\.(mp4|webm|mov)$/i.test(asset.name));
        if (cover && image) image.src = this.assetUrl(track, cover);
        if (videoCover) {
            const video = document.createElement('video');
            video.className = 'Mediaplayer-beatmap-video';
            video.src = this.assetUrl(track, videoCover);
            video.autoplay = true;
            video.loop = true;
            video.muted = true;
            video.playsInline = true;
            document.querySelector('.cover-overlay')?.prepend(video);
            this.syncCoverPlayback(!this.audio.paused);
        } else if (track.type === 'osu') this.applyBeatmap(track);
        // Für Material You („Farbe synchronisieren: Cover-Art“).
        this.coverArtUrl = cover ? this.assetUrl(track, cover) : '';
        window.dispatchEvent(new CustomEvent('astrie-cover-art', { detail: { url: this.coverArtUrl } }));
        this.startStoryboard(track);
    },

    // osu!-Storyboard (JavaScript/Medien/Storyboard.js) als Ebene über Cover und Video.
    // Läuft mit „Beatmap-Storyboard“ oder „Beatmap-Effekte automatisch“, sobald die Map eins hat.
    async startStoryboard(track) {
        this.stopStoryboard();
        const options = Osu.options();
        const auto = options.enabled && options.autoEffects;
        if (track?.type !== 'osu' || !options.enabled || !(options.storyboard || auto)) return;
        if (!(track.files || []).some(file => /\.(osb|osu)$/i.test(file.name))) return;
        const token = ++this.storyboardToken;
        try {
            await window.AstrieRuntime?.loadScript('/JavaScript/Medien/Storyboard.js');
            const dateien = track.files.map(file => ({ name: file.name, blob: file.blob }));
            const szene = await window.Storyboard?.ausDateien(dateien, track.beatmap);
            if (!szene || token !== this.storyboardToken || this.tracks[this.currentIndex] !== track) return;
            const overlay = document.querySelector('.cover-overlay');
            if (!overlay) return;
            const canvas = document.createElement('canvas');
            canvas.className = 'Mediaplayer-storyboard';
            canvas.setAttribute('aria-hidden', 'true');
            overlay.append(canvas);
            this.storyboard = { token, canvas, bild: window.Storyboard.erstellen(canvas, szene) };
            RenderKern.run('osu-storyboard', () => {
                const storyboard = this.storyboard;
                if (!storyboard || storyboard.token !== token) return false;
                // Nur zeichnen, wenn man es sieht. Gleiche Zeit + gleiche Größe = kein neues Bild.
                if (!document.hidden && this.coverSichtbar()) {
                    storyboard.bild.zeichnen(this.audio.currentTime * 1000);
                }
                return true;
            }, { priority: 28 });
        } catch (error) {
            console.warn('[Mediaplayer] Storyboard konnte nicht geladen werden:', error);
        }
    },

    stopStoryboard() {
        this.storyboardToken += 1;
        RenderKern.stop('osu-storyboard');
        if (!this.storyboard) return;
        this.storyboard.bild.zerstoeren();
        this.storyboard.canvas.remove();
        this.storyboard = null;
    },

    // Friert das aktuelle Cover (Bild + evtl. Video) als Ebene ein, damit es über dem neuen ausblenden kann.
    snapshotCover() {
        const overlay = document.querySelector('.cover-overlay');
        if (!overlay) return null;
        const layer = document.createElement('div');
        layer.className = 'cover-fade-layer';
        layer.setAttribute('aria-hidden', 'true');
        // Das alte, schon dekodierte Bild selbst in die Ausblend-Ebene verschieben (keine zweite Dekodierung)
        // und an seiner Stelle ein frisches <img> für das neue Cover einsetzen.
        const image = overlay.querySelector('.cover-center');
        if (image?.currentSrc || image?.src) {
            const fresh = document.createElement('img');
            fresh.className = 'cover-center';
            fresh.decoding = 'async';
            fresh.alt = image.alt || '';
            image.replaceWith(fresh);
            image.className = 'cover-fade-image';
            layer.append(image);
        }
        const video = overlay.querySelector('.Mediaplayer-beatmap-video');
        if (video) {
            // Letztes Bild einfrieren: sonst dekodieren während der Überblendung zwei Videos gleichzeitig.
            video.pause();
            video.className = 'cover-fade-video';
            layer.append(video);
        }
        if (!layer.childElementCount) return null;
        overlay.append(layer);
        return layer;
    },

    fadeOutCoverSnapshot(layer, seconds) {
        const image = document.querySelector('.cover-center');
        let started = false;
        const cleanup = () => {
            layer.querySelectorAll('video').forEach(video => {
                video.pause();
                video.removeAttribute('src');
                video.load();
            });
            layer.remove();
        };
        const begin = () => {
            if (started) return;
            started = true;
            layer.style.setProperty('--cover-fade-duration', `${seconds}s`);
            // Im nächsten Frame starten, damit die Transition greift (ohne erzwungenes Layout).
            requestAnimationFrame(() => layer.classList.add('is-leaving'));
            window.setTimeout(cleanup, seconds * 1000 + 250);
        };
        // Erst ausblenden, wenn das neue Cover fertig dekodiert ist (decode() läuft außerhalb des Hauptthreads),
        // sonst blitzt kurz das leere Bild durch oder die Dekodierung bremst den ersten Frame.
        if (image?.src && typeof image.decode === 'function') {
            image.decode().then(begin, begin);
            window.setTimeout(begin, 1200);
        } else begin();
    },

    syncCoverPlayback(playing) {
        const cover = document.querySelector('.Mediaplayer-cover');
        cover?.classList.toggle('is-playing', playing);
        const video = cover?.querySelector('.Mediaplayer-beatmap-video');
        if (!video) return;
        // Player zu oder verdeckt: Video nicht dekodieren (der Video-Wächter setzt es fort, sobald man es sieht)
        if (playing && window.AstrieVideoWaechter && !AstrieVideoWaechter.darfLaufen(video)) return;
        if (video.readyState >= 1) {
            const track = this.tracks[this.currentIndex];
            const offset = track?.type === 'osu' ? (track.beatmap?.videoOffset || 0) / 1000 : 0;
            const wantedTime = Math.max(0, this.audio.currentTime - offset);
            if (!playing || Math.abs(video.currentTime - wantedTime) > 0.25) {
                try { video.currentTime = wantedTime; } catch {}
            }
        }
        if (playing) video.play().catch(() => {});
        else video.pause();
    },

    clearBeatmapVisuals() {
        this.stopStoryboard();
        document.querySelector('.Mediaplayer-beatmap-video')?.remove();
        const image = document.querySelector('.cover-center');
        if (image) image.src = '/Res/Bild/Hintergrund/Default-Banner.png';
    },

    renderBeatmapGameplay() {
        const track = this.tracks[this.currentIndex];
        const options = Osu.options();
        const container = document.querySelector('.Mediaplayer-cover');
        const enabled = Boolean(
            track?.type === 'osu'
            && track.beatmap?.mode === 0
            && options.enabled
            && options.gameplay_standard
            && container
        );

        if (!enabled) {
            this.stopGameplayLoop();
            document.querySelectorAll('.Mediaplayer-gameplay, .Mediaplayer-gameplay-gpu').forEach(element => element.remove());
            this.gameplayElements.clear();
            this.gameplaySliderPaths.clear();
            this.gameplaySliderBalls.clear();
            this.gameplayWindowIndex = 0;
            this.activeGameplaySliders.clear();
            return;
        }

        let overlay = container.querySelector('.Mediaplayer-gameplay');
        if (!overlay) {
            overlay = document.createElement('div');
            overlay.className = 'Mediaplayer-gameplay';
            overlay.setAttribute('aria-label', 'osu! Standard-Beatmap');
            container.append(overlay);
        }
        // Web-Render „Astrie framework“: Gameplay auf der GPU (fällt ohne WebGL2 von selbst hierher zurück).
        if (window.AstrieRender?.useGpu() && this._renderGameplayGpu(track, container, overlay, options)) return;
        container.querySelector('.Mediaplayer-gameplay-gpu')?.remove();

        let sliderLayer = overlay.querySelector('.Mediaplayer-slider-layer');
        if (!sliderLayer) {
            sliderLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            sliderLayer.classList.add('Mediaplayer-slider-layer');
            sliderLayer.setAttribute('viewBox', '0 0 512 384');
            sliderLayer.setAttribute('preserveAspectRatio', 'none');
            sliderLayer.setAttribute('aria-hidden', 'true');
            overlay.prepend(sliderLayer);
        }
        this._ensureGameplayCursor(overlay);

        const objects = track.beatmap.hitObjects || [];
        const now = this.audio.currentTime * 1000;
        const approachTime = this._beatmapApproachTime(track.beatmap);
        const autoplay = Boolean(options.gameplay_autoplay_standard);
        const circleDiameter = Math.max(40, 108.8 - 8.96 * (track.beatmap.circleSize || 5));
        const visibleIndices = new Set();
        const material = OsuMaterialSkin.aktiv();
        OsuMaterialSkin.overlayMarkieren(overlay, material);
        this._skinNumbers();
        // Größen im CSS hängen an der Kreisgröße (Rand, Zahl), Einblenden an der Anflugzeit.
        const circleVar = String(circleDiameter / 512);
        if (overlay.dataset.circle !== circleVar || overlay.dataset.fade !== String(approachTime)) {
            overlay.dataset.circle = circleVar;
            overlay.dataset.fade = String(approachTime);
            overlay.style.setProperty('--osu-circle', circleVar);
            overlay.style.setProperty('--osu-fade', `${Math.round(approachTime * 0.35)}ms`);
        }

        // Fenster ueber die zeitsortierten Objekte statt forEach ueber alle.
        let start = Math.min(this.gameplayWindowIndex || 0, objects.length);
        while (start < objects.length && objects[start].endTime + 600 < now) start += 1;
        this.gameplayWindowIndex = start;

        for (let index = start; index < objects.length; index += 1) {
            const object = objects[index];
            const untilHit = object.time - now;
            if (untilHit > approachTime) break;
            if (this.gameplayHandled.has(index)) continue;
            const isSlider = object.kind === 'slider';
            // Material You zeichnet Spinner als eigenen Kreis-Fortschritt bis zum Ende, Klassisch nur als Kreis am Start.
            const isSpinner = material && object.kind === 'spinner';
            const expiresAt = isSlider ? object.endTime + 180 : isSpinner ? object.endTime + 120 : object.time + 220;
            if (now > expiresAt) {
                // Verpasst (nur beim Selberspielen und nur gerade eben, nicht nach einem Sprung im Song)
                if (material && !autoplay && !isSpinner && now - expiresAt < 150) OsuMaterialSkin.urteil(overlay, object.x, object.y, 'miss');
                this.gameplayHandled.add(index);
                this.activeGameplaySliders.delete(index);
                this.gameplayElements.get(index)?.remove();
                this.gameplayElements.delete(index);
                this.gameplaySliderPaths.get(index)?.remove();
                this.gameplaySliderPaths.delete(index);
                this._removeSliderBall(overlay, index);
                continue;
            }

            visibleIndices.add(index);
            if (isSlider) this._renderSliderPath(sliderLayer, object, index, circleDiameter);
            let circle = this.gameplayElements.get(index);
            if (!circle) {
                circle = isSpinner
                    ? OsuMaterialSkin.spinnerElement(this._comboColor(track.beatmap, object))
                    : this._createBeatmapCircle(object, index, circleDiameter, autoplay);
                this.gameplayElements.set(index, circle);
                overlay.append(circle);
            }

            if (isSpinner) {
                const progress = Math.max(0, Math.min(1, (now - object.time) / Math.max(1, object.endTime - object.time)));
                OsuMaterialSkin.spinnerStand(circle, progress);
                if (autoplay && now >= object.time) {
                    const winkel = (now - object.time) / 70;
                    this._moveGameplayCursor(256 + Math.cos(winkel) * 120, 192 + Math.sin(winkel) * 120);
                }
                if (now >= object.endTime) {
                    this.gameplayHandled.add(index);
                    if (autoplay) OsuMaterialSkin.urteil(overlay, 256, 192, '300');
                    circle.classList.add('is-hit');
                    window.setTimeout(() => circle.remove(), 200);
                    this.gameplayElements.delete(index);
                }
                continue;
            }

            const approach = circle.querySelector('.Mediaplayer-approach-circle');
            const sliderActive = isSlider && (this.activeGameplaySliders.has(index) || autoplay && untilHit <= 12);
            if (sliderActive && !this.activeGameplaySliders.has(index)) {
                this.activeGameplaySliders.add(index);
                circle.classList.add('is-following');
            }
            if (isSlider && material) OsuMaterialSkin.sliderSchmuckStand(this.gameplaySliderPaths.get(index), object, now);

            if (isSlider && sliderActive) {
                this._updateSliderBall(overlay, object, index, now, circleDiameter);
                if (now > object.endTime + 40) {
                    this.gameplayHandled.add(index);
                    this.activeGameplaySliders.delete(index);
                    if (material) OsuMaterialSkin.urteilAmSliderEnde(overlay, object);
                    circle.classList.add('is-hit');
                    window.setTimeout(() => circle.remove(), 200);
                    this.gameplayElements.delete(index);
                    this.gameplaySliderPaths.get(index)?.remove();
                    this.gameplaySliderPaths.delete(index);
                    this._removeSliderBall(overlay, index);
                }
            } else if (approach) {
                const scale = 1 + Math.max(0, untilHit) / approachTime * 2.4;
                approach.style.transform = `scale(${scale})`;
            }

            if (!isSlider && autoplay && untilHit <= 12) {
                this.gameplayHandled.add(index);
                this._moveGameplayCursor(object.x, object.y);
                if (material) OsuMaterialSkin.urteil(overlay, object.x, object.y, '300');
                circle.classList.add('is-hit');
                window.setTimeout(() => circle.remove(), 200);
                this.gameplayElements.delete(index);
            }
        }

        this.gameplayElements.forEach((circle, index) => {
            if (!visibleIndices.has(index) && !this.gameplayHandled.has(index)) {
                circle.remove();
                this.gameplayElements.delete(index);
            }
        });
        OsuMaterialSkin.spurZeichnen(overlay, material);
    },

    // ------------------------------------------------------------------ osu!-Gameplay auf der GPU

    // Gleiche Spiellogik wie der DOM-Weg (Fenster über die Objekte, Autoplay, Slider folgen, Ablauf),
    // gezeichnet wird aber in ein Canvas über dem ganzen Cover. false = GPU nicht verfügbar.
    _renderGameplayGpu(track, container, overlay, options) {
        let canvas = container.querySelector('canvas.Mediaplayer-gameplay-gpu');
        if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.className = 'Mediaplayer-gameplay-gpu';
            canvas.setAttribute('aria-hidden', 'true');
            container.insertBefore(canvas, overlay);
        }
        const layer = AstrieRender.gameplayLayer(canvas);
        if (!layer) {
            container.querySelector('canvas.Mediaplayer-gameplay-gpu')?.remove();
            return false;
        }
        canvas = layer.canvas; // nach einem Kontextverlust ein frisches Canvas an derselben Stelle
        // Reste vom DOM-Weg wegräumen (z. B. nach dem Umschalten mitten im Song).
        if (this.gameplayElements.size || this.gameplaySliderPaths.size || this.gameplaySliderBalls.size) {
            this.gameplayElements.forEach(element => element.remove());
            this.gameplaySliderBalls.forEach(element => element.remove());
            this.gameplayElements.clear();
            this.gameplaySliderPaths.clear();
            this.gameplaySliderBalls.clear();
        }
        overlay.querySelector('.Mediaplayer-slider-layer')?.remove();
        overlay.querySelectorAll('.Mediaplayer-hit-circle, .Mediaplayer-slider-ball').forEach(element => element.remove());
        this._ensureGameplayCursor(overlay);
        this._bindGameplayGpuInput(container);

        const size = this.visualizerCanvasSize(canvas);
        const dpr = window.devicePixelRatio || 1;
        const width = Math.max(1, Math.round(size.width * dpr));
        const height = Math.max(1, Math.round(size.height * dpr));
        if (canvas.width !== width || canvas.height !== height) {
            canvas.width = width;
            canvas.height = height;
        }

        const beatmap = track.beatmap;
        const objects = beatmap.hitObjects || [];
        const now = this.audio.currentTime * 1000;
        const approachTime = this._beatmapApproachTime(beatmap);
        const autoplay = Boolean(options.gameplay_autoplay_standard);
        const circleDiameter = Math.max(40, 108.8 - 8.96 * (beatmap.circleSize || 5));
        const material = OsuMaterialSkin.aktiv();
        OsuMaterialSkin.overlayMarkieren(overlay, material);

        // --- Spiellogik (wie renderBeatmapGameplay)
        let start = Math.min(this.gameplayWindowIndex || 0, objects.length);
        while (start < objects.length && objects[start].endTime + 600 < now) start += 1;
        this.gameplayWindowIndex = start;
        const visible = [];
        for (let index = start; index < objects.length; index += 1) {
            const object = objects[index];
            const untilHit = object.time - now;
            if (untilHit > approachTime) break;
            if (this.gameplayHandled.has(index)) continue;
            const isSlider = object.kind === 'slider';
            const isSpinner = material && object.kind === 'spinner';
            const expiresAt = isSlider ? object.endTime + 180 : isSpinner ? object.endTime + 120 : object.time + 220;
            if (now > expiresAt) {
                if (material && !autoplay && !isSpinner && now - expiresAt < 150) OsuMaterialSkin.urteil(overlay, object.x, object.y, 'miss');
                this.gameplayHandled.add(index);
                this.activeGameplaySliders.delete(index);
                continue;
            }
            if (isSpinner) {
                const progress = Math.max(0, Math.min(1, (now - object.time) / Math.max(1, object.endTime - object.time)));
                if (autoplay && now >= object.time) {
                    const winkel = (now - object.time) / 70;
                    this._moveGameplayCursor(256 + Math.cos(winkel) * 120, 192 + Math.sin(winkel) * 120);
                }
                if (now >= object.endTime) {
                    this.gameplayHandled.add(index);
                    if (autoplay) OsuMaterialSkin.urteil(overlay, 256, 192, '300');
                    continue;
                }
                visible.push({ index, object, untilHit, spinner: progress });
                continue;
            }
            if (isSlider && autoplay && untilHit <= 12) this.activeGameplaySliders.add(index);
            const following = isSlider && this.activeGameplaySliders.has(index);
            let ball = null;
            if (following) {
                ball = this._sliderBallPoint(object, now);
                if (autoplay) this._moveGameplayCursor(ball.x, ball.y);
                if (now > object.endTime + 40) {
                    this.gameplayHandled.add(index);
                    this.activeGameplaySliders.delete(index);
                    this.gameplayHitAt.set(index, now);
                    if (material) OsuMaterialSkin.urteilAmSliderEnde(overlay, object);
                    continue;
                }
            }
            if (!isSlider && autoplay && untilHit <= 12) {
                this.gameplayHandled.add(index);
                this._moveGameplayCursor(object.x, object.y);
                this.gameplayHitAt.set(index, now);
                if (material) OsuMaterialSkin.urteil(overlay, object.x, object.y, '300');
                continue;
            }
            visible.push({ index, object, untilHit, following, ball });
        }
        // Treffer ploppen 200 ms lang auf (scale 1 → 1,35, ausblenden).
        const pops = [];
        this.gameplayHitAt.forEach((at, index) => {
            const age = now - at;
            if (age < 0 || age >= 200 || !this.gameplayHandled.has(index)) this.gameplayHitAt.delete(index);
            else pops.push({ index, object: objects[index], age });
        });

        // --- Zeichnen: Spielfeld 512×384 wie im CSS (60 % breit, mittig, 8/480 nach unten versetzt).
        const scale = width * 0.6 / 512;
        const originX = width * 0.2;
        const originY = height * (0.1 + 8 / 480);
        const px = value => originX + value * scale;
        const py = value => originY + value * scale;
        const radius = circleDiameter / 2 * scale;
        const atlas = this._gameplayAtlasFor(layer);
        const skin = this.activeSkin;
        const config = skin?.config || {};
        const images = atlas?.skinned ? atlas.rects : null;
        const font = this._skinNumbers();
        const fade = untilHit => Math.max(0, Math.min(1, (approachTime - untilHit) / Math.max(1, approachTime * 0.35)));

        layer.begin(width, height);
        // Frühere Objekte liegen oben: kleinere Tiefe. Pro Objekt: Bahn-Rand, Bahn, dann Kreis/Bilder.
        const entries = [...pops.map(pop => ({ ...pop, pop: true })), ...visible];
        // Spinner (Material You) zuletzt: Bilder werden in Reihenfolge gezeichnet, so liegt er über den nächsten Kreisen.
        if (material) entries.sort((a, b) => (a.spinner !== undefined) - (b.spinner !== undefined));
        const slot = 0.8 / (entries.length + 1);
        entries.forEach((entry, rank) => {
            const depth = 0.1 + rank * slot;
            const object = entry.object;
            const color = this._unitColor(this._comboColor(beatmap, object));
            const alpha = entry.pop ? 1 - entry.age / 200 : fade(entry.untilHit);
            if (alpha <= 0) return;
            if (material) {
                this._gpuMaterialObjekt(layer, atlas, entry, { px, py, scale, radius, circleDiameter, alpha, depth, slot, approachTime, beatmap, now });
                return;
            }

            if (!entry.pop && object.kind === 'slider' && object.pathPoints?.length > 1) {
                const border = config.sliderBorderColor ? this._unitColor(config.sliderBorderColor) : [1, 1, 1, 1];
                const body = config.sliderTrackColor
                    ? this._unitColor(config.sliderTrackColor)
                    : [color[0] * 0.35 + 20 / 255 * 0.65, color[1] * 0.35 + 20 / 255 * 0.65, color[2] * 0.35 + 30 / 255 * 0.65, 1];
                const outerRadius = circleDiameter * (skin ? 1.16 : 1) / 2 * scale;
                const innerRadius = circleDiameter * (skin ? 0.88 : 0.85) / 2 * scale;
                const points = this._sliderStamps(object, circleDiameter);
                const borderColor = [border[0], border[1], border[2], alpha];
                const bodyColor = [body[0], body[1], body[2], 0.9 * alpha];
                for (let i = 0; i < points.length; i += 2) layer.stamp(px(points[i]), py(points[i + 1]), outerRadius, borderColor, depth + slot * 0.5);
                for (let i = 0; i < points.length; i += 2) layer.stamp(px(points[i]), py(points[i + 1]), innerRadius, bodyColor, depth + slot * 0.25);
            }

            const grow = entry.pop ? 1 + entry.age / 200 * 0.35 : 1;
            const cx = px(object.x);
            const cy = py(object.y);
            const r = radius * grow;
            if (images?.has('hitcircle')) layer.image(cx, cy, r * 2, r * 2, images.get('hitcircle'), alpha, depth);
            else layer.disc(cx, cy, r, [color[0], color[1], color[2], alpha], 0.14, depth);
            if (images?.has('hitcircleoverlay') && !config.hitCircleOverlayAboveNumber) layer.image(cx, cy, r * 2, r * 2, images.get('hitcircleoverlay'), alpha, depth);
            this._gpuNumber(layer, atlas, font, this._comboNumber(beatmap, entry.index), cx, cy, r, alpha, depth);
            if (images?.has('hitcircleoverlay') && config.hitCircleOverlayAboveNumber) layer.image(cx, cy, r * 2, r * 2, images.get('hitcircleoverlay'), alpha, depth);
            if (entry.pop) return;

            if (!entry.following) {
                const ring = 1 + Math.max(0, entry.untilHit) / approachTime * 2.4;
                if (images?.has('approachcircle')) layer.image(cx, cy, radius * 2 * ring, radius * 2 * ring, images.get('approachcircle'), alpha, depth);
                else layer.ring(cx, cy, radius * ring, [color[0], color[1], color[2], alpha], 0.06, depth);
            } else if (entry.ball) {
                const bx = px(entry.ball.x);
                const by = py(entry.ball.y);
                if (images?.has('sliderfollowcircle')) layer.image(bx, by, radius * 2, radius * 2, images.get('sliderfollowcircle'), 1, depth);
                else layer.disc(bx, by, radius, [color[0], color[1], color[2], 1], 0.14, depth);
            }
        });
        layer.end();
        OsuMaterialSkin.spurZeichnen(overlay, material);
        return true;
    },

    // Ein Objekt im Standard-Skin „Material You“ auf der GPU: Slider-Bahn (Rand Ton 80, Bahn Ton 30, Mitte),
    // Ticks und Umkehrpfeile, Kreis (Ring mit Lücken + Ton-90-Fläche + dunkle Zahl), Anflugkreis, Sliderball, Spinner.
    _gpuMaterialObjekt(layer, atlas, entry, k) {
        const { px, py, scale, radius, circleDiameter, alpha, depth, slot, approachTime, beatmap, now } = k;
        const object = entry.object;
        if (entry.pop && object.kind === 'slider') return;
        const t = OsuMaterialSkin.toene(this._comboColor(beatmap, object));
        const mit = (farbe, a) => [farbe[0], farbe[1], farbe[2], a];
        const rects = atlas?.rects;

        if (entry.spinner !== undefined) {
            const R = OsuMaterialSkin.SPINNER_RADIUS * scale;
            const cx = px(256);
            const cy = py(192);
            const dicke = R * 0.055;
            // Ring hinter der Welle: größere Tiefe als ihre Stempel
            layer.ring(cx, cy, R + dicke / 2, mit(t.t30Gpu, 0.9 * alpha), dicke / (R + dicke / 2), depth + slot * 0.4);
            const p = entry.spinner;
            if (p > 0) {
                const schritte = Math.max(2, Math.round(p * 2 * Math.PI * R / (dicke * 0.4)));
                for (let i = 0; i <= schritte; i += 1) {
                    const anteil = p * i / schritte;
                    const winkel = anteil * Math.PI * 2 - Math.PI / 2;
                    const rr = R + Math.sin(anteil * Math.PI * 2 * 14) * R * 0.035;
                    layer.stamp(cx + Math.cos(winkel) * rr, cy + Math.sin(winkel) * rr, dicke / 2, mit(t.t80Gpu, alpha), depth + slot * 0.3);
                }
            }
            if (rects?.has('md-keks')) layer.image(cx, cy, R * 0.66, R * 0.66, rects.get('md-keks'), alpha, depth, t.t90Gpu);
            else layer.disc(cx, cy, R * 0.3, mit(t.t90Gpu, alpha), 0, depth);
            this._gpuNumber(layer, atlas, null, Math.round(p * 100), cx, cy, R * 0.2, alpha, depth, t.t10Gpu);
            return;
        }

        if (!entry.pop && object.kind === 'slider' && object.pathPoints?.length > 1) {
            const points = this._sliderStamps(object, circleDiameter);
            const aussen = circleDiameter / 2 * scale;
            const rand = mit(t.t80Gpu, alpha);
            const bahn = mit(t.t30Gpu, 0.95 * alpha);
            const kern = mit(t.kernGpu, 0.8 * alpha);
            for (let i = 0; i < points.length; i += 2) layer.stamp(px(points[i]), py(points[i + 1]), aussen, rand, depth + slot * 0.5);
            for (let i = 0; i < points.length; i += 2) layer.stamp(px(points[i]), py(points[i + 1]), aussen * 0.85, bahn, depth + slot * 0.25);
            for (let i = 0; i < points.length; i += 2) layer.stamp(px(points[i]), py(points[i + 1]), aussen * 0.45, kern, depth + slot * 0.2);
            const stand = OsuMaterialSkin.sliderStand(object, now);
            OsuMaterialSkin.ticks(object).forEach(f => {
                if (!OsuMaterialSkin.tickSichtbar(f, stand)) return;
                const punkt = Osu.pointOnPath(object.pathPoints, object.pathLength * f, object.pathLength);
                layer.disc(px(punkt.x), py(punkt.y), radius * 0.14, [1, 1, 1, 0.85 * alpha], 0, depth);
            });
            const pfeile = OsuMaterialSkin.pfeile(object, stand);
            const pfeil = (punkt, winkel) => {
                if (!rects?.has('md-quadrat')) return;
                const seite = radius * 1.24;
                layer.image(px(punkt.x), py(punkt.y), seite, seite, rects.get('md-quadrat'), alpha, depth, t.t90Gpu);
                const stufe = ((Math.round(winkel / 15) % 24) + 24) % 24;
                layer.image(px(punkt.x), py(punkt.y), seite, seite, rects.get(`md-pfeil-${stufe}`), alpha, depth, t.t10Gpu);
            };
            const enden = OsuMaterialSkin.bahnEnden(object);
            if (pfeile.ende) pfeil(enden.ende, enden.endeWinkel);
            if (pfeile.anfang && stand.span >= 0) pfeil(enden.anfang, enden.anfangWinkel);
        }

        const grow = entry.pop ? 1 + entry.age / 200 * 0.35 : 1;
        const cx = px(object.x);
        const cy = py(object.y);
        const r = radius * grow;
        if (!entry.following || entry.pop) {
            layer.gapRing(cx, cy, r, mit(t.t80Gpu, alpha), 0.12, depth);
            layer.disc(cx, cy, r * 0.78, mit(t.t90Gpu, alpha), 0, depth);
            this._gpuNumber(layer, atlas, null, this._comboNumber(beatmap, entry.index), cx, cy, r * 0.82, alpha, depth, t.t10Gpu);
        }
        if (entry.pop) return;
        if (!entry.following) {
            const ring = 1 + Math.max(0, entry.untilHit) / approachTime * 2.4;
            layer.ring(cx, cy, radius * ring, mit(t.t80Gpu, alpha), 0.045, depth);
        } else if (entry.ball) {
            const bx = px(entry.ball.x);
            const by = py(entry.ball.y);
            layer.disc(bx, by, radius * 1.7, mit(t.t80Gpu, 0.18), 0, depth);
            layer.ring(bx, by, radius * 1.7, mit(t.t80Gpu, 1), 0.04, depth);
            layer.disc(bx, by, radius * 0.62, mit(t.t90Gpu, 1), 0, depth);
            layer.disc(bx, by, radius * 0.24, mit(t.t30Gpu, 1), 0, depth);
        }
    },

    _sliderBallPoint(object, now) {
        const elapsed = Math.max(0, now - object.time);
        const spanDuration = Math.max(1, object.spanDuration);
        const span = Math.min(object.spanCount - 1, Math.floor(elapsed / spanDuration));
        let progress = Math.min(1, (elapsed - span * spanDuration) / spanDuration);
        if (span % 2) progress = 1 - progress;
        return Osu.pointOnPath(object.pathPoints, object.pathLength * progress, object.pathLength);
    },

    // Punkte entlang der Slider-Bahn (osu!-Koordinaten), Abstand ~8 % des Kreisdurchmessers; einmal pro Slider.
    _sliderStamps(object, diameter) {
        const cached = this.gameplayStamps.get(object);
        if (cached?.diameter === diameter) return cached.points;
        const step = Math.max(0.5, diameter * 0.08);
        const points = [];
        const path = object.pathPoints;
        points.push(path[0].x, path[0].y);
        let carry = 0;
        for (let i = 1; i < path.length; i += 1) {
            const ax = path[i - 1].x;
            const ay = path[i - 1].y;
            const length = Math.hypot(path[i].x - ax, path[i].y - ay);
            let at = step - carry;
            while (at <= length) {
                const t = at / length;
                points.push(ax + (path[i].x - ax) * t, ay + (path[i].y - ay) * t);
                at += step;
            }
            carry = length - (at - step);
        }
        const last = path[path.length - 1];
        points.push(last.x, last.y);
        const result = new Float32Array(points);
        this.gameplayStamps.set(object, { diameter, points: result });
        return result;
    },

    _unitColor(text) {
        return window.AstrieRender ? AstrieRender.parseColor(text || '#dd69b9') : [1, 1, 1, 1];
    },

    // Combo-Zahl: Skin-Ziffern (0,8 × relativ zu 128 px) oder die Standard-Ziffern aus dem Atlas (47,5 % des Durchmessers).
    _gpuNumber(layer, atlas, font, value, cx, cy, radius, alpha, depth, tint) {
        if (!atlas) return;
        const digits = String(value).split('');
        const skinDigits = atlas.skinned && font && digits.every(digit => atlas.rects.has(`skin-${digit}`));
        let glyphs;
        let overlap = 0;
        if (skinDigits) {
            const k = radius * 2 / 128 * 0.8;
            glyphs = digits.map(digit => {
                const glyph = font.digits[Number(digit)];
                return { uv: atlas.rects.get(`skin-${digit}`), w: glyph.width * k, h: glyph.height * k, advance: glyph.width * k };
            });
            overlap = font.overlap * k;
        } else {
            const k = radius * 2 * 0.475 / atlas.digitSize;
            glyphs = digits.map(digit => {
                const glyph = atlas.digits[digit];
                return { uv: atlas.rects.get(`text-${digit}`), w: glyph.cellWidth * k, h: glyph.cellHeight * k, advance: glyph.advance * k };
            });
        }
        const total = glyphs.reduce((sum, glyph) => sum + glyph.advance, 0) - overlap * (glyphs.length - 1);
        let left = cx - total / 2;
        glyphs.forEach(glyph => {
            layer.image(left + glyph.advance / 2, cy, glyph.w, glyph.h, glyph.uv, alpha, depth, tint);
            left += glyph.advance - overlap;
        });
    },

    // Textur-Atlas: Standard-Ziffern (immer) + Bilder und Ziffern des aktiven Skins. Wird im Hintergrund gebaut;
    // bis er fertig ist, zeichnet der GPU-Weg die Standard-Kreise ohne Zahlen.
    _gameplayAtlasFor(layer) {
        const skin = this.activeSkin;
        const font = this._skinNumbers();
        const material = OsuMaterialSkin.aktiv();
        const key = `${skin?.id || 'standard'}:${font ? 'ziffern' : 'text'}:${material ? 'material' : 'klassisch'}`;
        const atlas = this.gameplayAtlas;
        if (atlas?.key === key && atlas.ready) {
            layer.setAtlas(key, atlas.canvas);
            return atlas;
        }
        if (atlas?.key === key) return null;
        const pending = { key, ready: false };
        this.gameplayAtlas = pending;
        const load = name => {
            const url = skin ? this._skinAssetUrl(name) : '';
            if (!url) return Promise.resolve(null);
            const image = new Image();
            image.src = url;
            return image.decode().then(() => ({ key: name, source: image, width: image.naturalWidth, height: image.naturalHeight }), () => null);
        };
        Promise.all(['hitcircle', 'hitcircleoverlay', 'approachcircle', 'sliderfollowcircle'].map(load)).then(skinImages => {
            if (this.gameplayAtlas !== pending) return;
            // Standard-Ziffern einmal groß rendern (fett, weiß, leichter Schatten wie im CSS).
            const digitSize = 96;
            const digits = {};
            const items = [];
            for (let digit = 0; digit <= 9; digit += 1) {
                const cell = document.createElement('canvas');
                const context = cell.getContext('2d');
                // Material You: etwas leichter und ohne Schatten (die Zahl wird dunkel eingefärbt)
                const fontSpec = `${material ? 500 : 700} ${digitSize}px Google-sans, Arial, sans-serif`;
                context.font = fontSpec;
                const advance = context.measureText(String(digit)).width;
                cell.width = Math.ceil(advance + 16);
                cell.height = Math.ceil(digitSize * 1.3);
                context.font = fontSpec;
                context.textAlign = 'center';
                context.textBaseline = 'middle';
                context.fillStyle = '#fff';
                if (!material) {
                    context.shadowColor = 'rgba(0, 0, 0, 0.5)';
                    context.shadowBlur = 4;
                    context.shadowOffsetY = 2;
                }
                context.fillText(String(digit), cell.width / 2, cell.height / 2 + digitSize * 0.05);
                digits[digit] = { advance, cellWidth: cell.width, cellHeight: cell.height };
                items.push({ key: `text-${digit}`, source: cell, width: cell.width, height: cell.height });
            }
            skinImages.filter(Boolean).forEach(item => items.push(item));
            if (material) OsuMaterialSkin.atlasBilder().forEach(item => items.push(item));
            font?.digits.forEach((glyph, digit) => {
                if (glyph) items.push({ key: `skin-${digit}`, source: glyph.image, width: glyph.image.naturalWidth, height: glyph.image.naturalHeight });
            });
            const packed = AstrieRender.packAtlas(items);
            Object.assign(pending, packed, { ready: true, digits, digitSize, skinned: Boolean(skin) });
        });
        return null;
    },

    // Klicks treffen im GPU-Weg kein Element mehr – stattdessen: welcher sichtbare Kreis liegt unter dem Zeiger?
    _bindGameplayGpuInput(container) {
        if (container.dataset.gpuInput) return;
        container.dataset.gpuInput = 'true';
        container.addEventListener('pointerdown', event => {
            if (event.button !== 0 || !container.querySelector('.Mediaplayer-gameplay-gpu')) return;
            const track = this.tracks[this.currentIndex];
            const options = Osu.options();
            if (!track?.beatmap || this.audio.paused || options.gameplay_autoplay_standard) return;
            const overlay = container.querySelector('.Mediaplayer-gameplay');
            const bounds = overlay?.getBoundingClientRect();
            if (!bounds?.width) return;
            const x = (event.clientX - bounds.left) / bounds.width * 512;
            const y = (event.clientY - bounds.top) / bounds.height * 384;
            const objects = track.beatmap.hitObjects || [];
            const now = this.audio.currentTime * 1000;
            const approachTime = this._beatmapApproachTime(track.beatmap);
            const radius = Math.max(40, 108.8 - 8.96 * (track.beatmap.circleSize || 5)) / 2;
            for (let index = this.gameplayWindowIndex || 0; index < objects.length; index += 1) {
                const object = objects[index];
                if (object.time - now > approachTime) break;
                if (this.gameplayHandled.has(index) || this.activeGameplaySliders.has(index)) continue;
                if (Math.hypot(object.x - x, object.y - y) > radius) continue;
                // Wie beim DOM-Kreis: nur ±180 ms um den Trefferzeitpunkt zählen.
                if (Math.abs(now - object.time) > 180) return;
                if (object.kind === 'slider') this.activeGameplaySliders.add(index);
                else if (object.kind !== 'spinner' || !OsuMaterialSkin.aktiv()) {
                    if (OsuMaterialSkin.aktiv()) OsuMaterialSkin.urteil(overlay, object.x, object.y, OsuMaterialSkin.bewertung(track.beatmap, Math.abs(now - object.time)));
                    this.gameplayHandled.add(index);
                    this.gameplayHitAt.set(index, now);
                }
                return;
            }
        });
    },

    _ensureGameplayCursor(overlay) {
        let cursor = overlay.querySelector('.Mediaplayer-osu-cursor');
        if (!cursor) {
            cursor = document.createElement('span');
            cursor.className = 'Mediaplayer-osu-cursor';
            cursor.setAttribute('aria-hidden', 'true');
            const image = document.createElement('img');
            image.alt = '';
            cursor.append(image);
            overlay.append(cursor);
        }
        const image = cursor.querySelector('img');
        const skinCursor = this._skinAssetUrl('cursor');
        cursor.classList.toggle('is-skinned', Boolean(skinCursor));
        if (image) {
            image.hidden = !skinCursor;
            if (skinCursor) image.src = skinCursor;
        }

        // Listener immer am Cover hosten: Das Gameplay-Overlay selbst hat
        // pointer-events:none, der alte Code hingegen hoerte nur auf den Kreisen.
        // Der aktuelle Cursor wird pro Event frisch gesucht, damit das Binding
        // auch nach overlay.replaceChildren() weiter funktioniert.
        if (!overlay.dataset.cursorBound) {
            overlay.dataset.cursorBound = 'true';
            const host = overlay.closest('.Mediaplayer-cover') || overlay;
            host.addEventListener('pointermove', event => {
                const current = overlay.querySelector('.Mediaplayer-osu-cursor');
                if (!current) return;
                const bounds = overlay.getBoundingClientRect();
                if (!bounds.width || !bounds.height) return;
                // Das Spielfeld (4:3) ist schmaler als das Cover: der Cursor darf darüber hinaus.
                const x = (event.clientX - bounds.left) / bounds.width * 100;
                const y = (event.clientY - bounds.top) / bounds.height * 100;
                current.style.left = `${x}%`;
                current.style.top = `${y}%`;
                current.classList.add('is-visible');
                OsuMaterialSkin.spurPunkt(x, y);
            });
            host.addEventListener('pointerleave', () => {
                overlay.querySelector('.Mediaplayer-osu-cursor')?.classList.remove('is-visible');
            });
        }
        this.gameplayCursor = cursor;
    },

    _moveGameplayCursor(x, y) {
        if (!this.gameplayCursor) return;
        this.gameplayCursor.style.left = `${x / 512 * 100}%`;
        this.gameplayCursor.style.top = `${y / 384 * 100}%`;
        this.gameplayCursor.classList.add('is-visible');
        OsuMaterialSkin.spurPunkt(x / 512 * 100, y / 384 * 100);
    },

    _renderSliderPath(layer, object, index, diameter) {
        if (this.gameplaySliderPaths.has(index)) return;
        const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        group.classList.add('Mediaplayer-slider-path');
        const track = this.tracks[this.currentIndex];
        const comboColor = this._comboColor(track?.beatmap, object);
        if (comboColor) group.style.setProperty('--osu-combo-color', comboColor);
        const borderColor = this.activeSkin?.config?.sliderBorderColor;
        if (borderColor) group.style.setProperty('--osu-slider-border-color', borderColor);
        const trackColor = this.activeSkin?.config?.sliderTrackColor;
        if (trackColor) group.style.setProperty('--osu-slider-track-color', trackColor);
        const pathData = object.pathPoints.map((point, pointIndex) => `${pointIndex ? 'L' : 'M'}${point.x} ${point.y}`).join(' ');
        const outline = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        outline.setAttribute('d', pathData);
        const skinned = Boolean(this.activeSkin);
        outline.setAttribute('stroke-width', String(diameter * (skinned ? 1.16 : 1)));
        outline.classList.add('Mediaplayer-slider-outline');
        const body = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        body.setAttribute('d', pathData);
        body.setAttribute('stroke-width', String(diameter * (skinned ? 0.88 : 0.85)));
        body.classList.add('Mediaplayer-slider-body');
        group.append(outline, body);
        // Material You: hellere Mitte, Ticks und Umkehrpfeile
        if (OsuMaterialSkin.aktiv()) OsuMaterialSkin.sliderSchmuck(group, object, diameter, pathData);
        layer.append(group);
        this.gameplaySliderPaths.set(index, group);
    },

    HINTERGRUND_DIM: 40, // % Abdunkeln, solange Hit-Circles laufen (Einstellungen → osu!)

    // Abdunkeln und Unschärfe für Hintergrund, Video und Storyboard hinter dem Gameplay (CSS: .Mediaplayer-cover:has(.Mediaplayer-gameplay)).
    applyGameplayHintergrund() {
        const zahl = (key, fallback, max) => Math.max(0, Math.min(max, Number(Nutzerspeicher.getSetting(key, fallback)) || 0));
        const dim = zahl('osuHintergrundDim', this.HINTERGRUND_DIM, 100);
        const blur = zahl('osuHintergrundBlur', 0, 20);
        const root = document.documentElement.style;
        root.setProperty('--osu-hintergrund-dim', String(dim / 100));
        root.setProperty('--osu-hintergrund-blur', `${blur}px`);
        // Unscharfe Ränder würden durchsichtig: etwas hineinzoomen
        root.setProperty('--osu-hintergrund-zoom', String(1 + blur * 0.008));
    },

    // Ohne Beatmap- und Skin-Farben wechseln sich die Standard-Farben pro Combo ab.
    DEFAULT_COMBO_COLORS: ['#dd69b9', '#6b9eff', '#9b77ed', '#ffb45c'],

    _comboColor(beatmap, object) {
        const beatmapColors = beatmap?.comboColors || [];
        const skinColors = this.activeSkin?.config?.comboColors || [];
        const palette = beatmapColors.length ? beatmapColors : skinColors.length ? skinColors : this.DEFAULT_COMBO_COLORS;
        return palette[(object?.comboColorIndex || 0) % palette.length];
    },

    _updateSliderBall(overlay, object, index, now, diameter) {
        let ball = this.gameplaySliderBalls.get(index);
        if (!ball || !ball.isConnected) {
            if (ball) this.gameplaySliderBalls.delete(index);
            ball = document.createElement('span');
            ball.className = 'Mediaplayer-slider-ball';
            ball.dataset.sliderBall = String(index);
            const skin = this._skinAssetUrl('sliderfollowcircle');
            if (skin) {
                ball.style.backgroundImage = `url("${skin}")`;
                ball.classList.add('has-custom-skin');
            }
            overlay.append(ball);
            this.gameplaySliderBalls.set(index, ball);
        }

        const elapsed = Math.max(0, now - object.time);
        const spanDuration = Math.max(1, object.spanDuration);
        const span = Math.min(object.spanCount - 1, Math.floor(elapsed / spanDuration));
        let progress = Math.min(1, (elapsed - span * spanDuration) / spanDuration);
        if (span % 2) progress = 1 - progress;
        const point = Osu.pointOnPath(object.pathPoints, object.pathLength * progress, object.pathLength);
        ball.style.left = `${point.x / 512 * 100}%`;
        ball.style.top = `${point.y / 384 * 100}%`;
        ball.style.width = `${diameter / 512 * 100}%`;
        const comboColor = this._comboColor(this.tracks[this.currentIndex]?.beatmap, object);
        if (comboColor) ball.style.setProperty('--osu-combo-color', comboColor);
        if (Osu.options().gameplay_autoplay_standard) {
            this._moveGameplayCursor(point.x, point.y);
        }
    },

    _removeSliderBall(overlay, index) {
        const ball = this.gameplaySliderBalls.get(index);
        if (ball) {
            ball.remove();
            this.gameplaySliderBalls.delete(index);
        } else {
            overlay.querySelector(`[data-slider-ball="${index}"]`)?.remove();
        }
    },

    _createBeatmapCircle(object, index, diameter, autoplay) {
        const circle = document.createElement('button');
        circle.type = 'button';
        circle.className = `Mediaplayer-hit-circle is-${object.kind}`;
        const comboColor = this._comboColor(this.tracks[this.currentIndex]?.beatmap, object);
        if (comboColor) circle.style.setProperty('--osu-combo-color', comboColor);
        circle.classList.toggle('has-custom-skin', Boolean(this.activeSkin));
        circle.dataset.hitObject = String(index);
        circle.setAttribute('aria-label', `Beatmap-Kreis ${index + 1}`);
        circle.style.left = `${object.x / 512 * 100}%`;
        circle.style.top = `${object.y / 384 * 100}%`;
        circle.style.width = `${diameter / 512 * 100}%`;
        circle.disabled = autoplay;

        const approach = document.createElement('span');
        approach.className = 'Mediaplayer-approach-circle';
        const skin = this._skinAssetUrl('approachcircle');
        if (skin) {
            approach.style.backgroundImage = `url("${skin}")`;
            approach.classList.add('is-skinned');
        }

        const hitCircle = document.createElement('span');
        hitCircle.className = 'Mediaplayer-hit-circle-face';
        const hitCircleSkin = this._skinAssetUrl('hitcircle');
        if (hitCircleSkin) {
            hitCircle.style.backgroundImage = `url("${hitCircleSkin}")`;
            hitCircle.classList.add('is-skinned');
        }

        const overlaySkin = this._skinAssetUrl('hitcircleoverlay');
        if (overlaySkin) {
            const overlay = document.createElement('span');
            overlay.className = 'Mediaplayer-hit-circle-overlay';
            overlay.style.backgroundImage = `url("${overlaySkin}")`;
            if (this.activeSkin?.config?.hitCircleOverlayAboveNumber) {
                overlay.style.zIndex = '2';
                hitCircle.append(overlay);
            } else {
                overlay.style.zIndex = '0';
                hitCircle.prepend(overlay);
            }
        }
        const number = document.createElement('span');
        number.className = 'Mediaplayer-hit-number';
        const beatmap = this.tracks[this.currentIndex]?.beatmap;
        this._fillHitNumber(number, this._comboNumber(beatmap, index));
        hitCircle.append(number);
        circle.append(approach, hitCircle);

        circle.addEventListener('click', () => {
            const track = this.tracks[this.currentIndex];
            const currentObject = track?.beatmap?.hitObjects?.[index];
            if (!currentObject || this.audio.paused) return;
            const difference = Math.abs(this.audio.currentTime * 1000 - currentObject.time);
            if (difference > 180) return;
            if (currentObject.kind === 'slider') {
                this.activeGameplaySliders.add(index);
                circle.classList.add('is-following');
                return;
            }
            if (OsuMaterialSkin.aktiv()) OsuMaterialSkin.urteil(circle.parentElement, currentObject.x, currentObject.y, OsuMaterialSkin.bewertung(track.beatmap, difference));
            this.gameplayHandled.add(index);
            this.gameplayElements.delete(index);
            circle.classList.add('is-hit');
            window.setTimeout(() => circle.remove(), 200);
        });
        return circle;
    },

    _beatmapApproachTime(beatmap) {
        const section = beatmap.approachRate ?? 5;
        return Math.max(450, Math.min(1800, 1800 - 120 * section));
    },

    startGameplayLoop() {
        const track = this.tracks[this.currentIndex];
        const options = Osu.options();
        if (this.audio.paused || track?.type !== 'osu' || !options.enabled) return;
        if (RenderKern.isActive('osu-gameplay')) return;
        // Läuft auch im versteckten Tab weiter (Hitsounds/Kiai), zeichnet dann aber nichts.
        RenderKern.run('osu-gameplay', () => {
            if (this.audio.paused) return false;
            const activeTrack = this.tracks[this.currentIndex];
            const activeOptions = Osu.options();
            if (activeTrack?.type !== 'osu' || !activeOptions.enabled) return false;
            Osu.tick(activeTrack, this.audio.currentTime * 1000);
            if (!document.hidden && activeTrack.beatmap?.mode === 0 && activeOptions.gameplay_standard) this.renderBeatmapGameplay();
            return true;
        }, { priority: 30, background: true });
    },

    stopGameplayLoop() {
        RenderKern.stop('osu-gameplay');
    },

    async syncBeatmapWallpaper() {
        const requestId = ++this.wallpaperSyncId;
        const track = this.tracks[this.currentIndex];
        const options = Nutzerspeicher.getSetting('osuOptions', {});
        const backgroundName = track?.type === 'osu' && track.beatmap?.backgroundFilename;
        const asset = backgroundName && track.files?.find(file => file.name.toLowerCase().split('/').pop() === backgroundName.split('/').pop().toLowerCase());
        const shouldOverride = Boolean(track?.type === 'osu' && options.enabled && options['wallpaper-override'] && asset
            && !window.WebWallpaper?.zeigtLiedbild?.());       // lebendiges Wallpaper, das das Beatmap-Bild selbst zeigt

        if (shouldOverride) {
            if (!this.wallpaperRestoreState) {
                try {
                    const state = await this._captureWallpaperState();
                    if (requestId !== this.wallpaperSyncId) return;
                    this.wallpaperRestoreState = state;
                } catch (error) {
                    console.warn('[Mediaplayer] Aktueller Hintergrund konnte nicht gesichert werden:', error);
                    return;
                }
            }
            if (requestId !== this.wallpaperSyncId) return;
            Nutzerspeicher.ladeHintergrund(this.assetUrl(track, asset), 'static');
            return;
        }

        if (this.wallpaperRestoreState) await this._restoreWallpaperState(requestId);
    },

    async _captureWallpaperState() {
        const saved = Nutzerspeicher.hintergrundLaden();
        const image = document.querySelector('.Desktop-wallpaper');
        const video = document.querySelector('.Desktop-video-wallpaper');
        const videoIsVisible = Boolean(video && video.style.display !== 'none');
        let url = saved.url;
        if (url?.startsWith('indexeddb:')) url = await Nutzerspeicher.resolveWallpaperUrl(url);
        if (!url) url = videoIsVisible ? video.currentSrc || video.querySelector('source')?.src : image?.currentSrc || image?.src;

        return {
            url,
            type: saved.url ? saved.type : videoIsVisible ? 'video' : 'static',
            videoTime: video?.currentTime || 0,
            videoWasPlaying: Boolean(video && !video.paused),
            imageObjectFit: image?.style.objectFit || 'cover'
        };
    },

    async _restoreWallpaperState(requestId) {
        const state = this.wallpaperRestoreState;
        if (!state || requestId !== this.wallpaperSyncId) return;
        if (!state.url) {
            this.wallpaperRestoreState = null;
            return;
        }

        const saved = Nutzerspeicher.hintergrundLaden();
        let url = saved.url || state.url;
        if (url.startsWith('indexeddb:')) url = await Nutzerspeicher.resolveWallpaperUrl(url);
        if (requestId !== this.wallpaperSyncId) return;
        this.wallpaperRestoreState = null;

        // Hatte eine Mod den Hintergrund gesetzt, kommt ihrer zurück, nicht der aus den Einstellungen.
        const mod = window.AstrieMods?.mods?.get(window.AstrieMods._hintergrundStapel?.at(-1));
        if (mod?.hintergrundUrl) { Nutzerspeicher.ladeHintergrund(mod.hintergrundUrl, mod.hintergrundTyp || 'static'); return; }

        const type = saved.url ? saved.type : state.type;
        Nutzerspeicher.ladeHintergrund(url, type);
        const image = document.querySelector('.Desktop-wallpaper');
        if (image) image.style.objectFit = state.imageObjectFit;

        if (type === 'video') {
            const video = document.querySelector('.Desktop-video-wallpaper');
            if (video) {
                const restoreTime = () => {
                    try { video.currentTime = state.videoTime; } catch {}
                    if (!state.videoWasPlaying) video.pause();
                };
                if (video.readyState >= 1) restoreTime();
                else video.addEventListener('loadedmetadata', restoreTime, { once: true });
            }
        }
    },

    async removeTrack(id, { ohneFrage = false } = {}) {
        const index = this.tracks.findIndex(track => track.id === id);
        if (index < 0) return;
        const confirmed = ohneFrage || window.Popup
            ? await window.Popup.confirm(`„${this.tracks[index].title}“ aus der Mediathek löschen?`, {
                title: 'Medium löschen',
                type: 'warning',
                confirmLabel: 'Löschen',
                danger: true
            })
            : window.confirm(`„${this.tracks[index].title}“ aus der Mediathek löschen?`);
        if (!confirmed) return;
        const wasCurrent = index === this.currentIndex;
        if (wasCurrent) {
            this.audio.pause();
            this.currentIndex = -1;
            await this.syncBeatmapWallpaper();
        }
        const db = await this.openDB();
        await new Promise((resolve, reject) => {
            const request = db.transaction(this.DB_STORE, 'readwrite').objectStore(this.DB_STORE).delete(id);
            request.onsuccess = resolve;
            request.onerror = () => reject(request.error);
        });
        for (const [key, url] of this.objectUrls) {
            if (key === id || key.startsWith(`${id}:`)) {
                URL.revokeObjectURL(url);
                this.objectUrls.delete(key);
            }
        }
        this.tracks.splice(index, 1);
        if (wasCurrent) {
            this.audio.removeAttribute('src');
            this.audio.load();
            Nutzerspeicher.setSetting('mediaplayerCurrentTrack', null);
            document.querySelectorAll('.Mediaplayer-gameplay, .Mediaplayer-gameplay-gpu').forEach(element => element.remove());
            this.gameplayElements.clear();
            this.gameplaySliderPaths.clear();
            this.gameplaySliderBalls.clear();
            this.gameplayWindowIndex = 0;
            this.activeGameplaySliders.clear();
            this.gameplayHandled.clear();
            this.clearBeatmapVisuals();
            if (this.tracks.length) this.select(Math.min(index, this.tracks.length - 1), false);
            else {
                document.querySelector('.Mediaplayer-title').textContent = 'Keine Musik ausgewählt';
                document.getElementById('Mediaplayer-arthur-id').textContent = '—';
            }
        } else if (index < this.currentIndex) this.currentIndex--;
        this.renderPlaylist();
        this.setStatus('Titel aus der Mediathek gelöscht.');
    },

    async clearLibrary() {
        this.audio.pause();
        this.stopGameplayLoop();
        this.cancelCrossfade();
        this.stopFadeOutPlayers();

        const database = await this.openDB();
        await new Promise((resolve, reject) => {
            const transaction = database.transaction(this.DB_STORE, 'readwrite');
            transaction.objectStore(this.DB_STORE).clear();
            transaction.oncomplete = resolve;
            transaction.onerror = () => reject(transaction.error || new Error('Playlist konnte nicht geleert werden.'));
            transaction.onabort = () => reject(transaction.error || new Error('Leeren der Playlist wurde abgebrochen.'));
        });

        for (const objectUrl of this.objectUrls.values()) URL.revokeObjectURL(objectUrl);
        this.objectUrls.clear();
        this.tracks = [];
        this.currentIndex = -1;
        Osu.stop();
        this.gameplayHandled.clear();
        this.gameplayElements.clear();
        this.gameplaySliderPaths.clear();
        this.gameplaySliderBalls.clear();
        this.gameplayWindowIndex = 0;
        this.activeGameplaySliders.clear();
        this.audio.removeAttribute('src');
        this.audio.load();
        this.renderPlayButton(false);
        this.syncCoverPlayback(false);
        this.clearBeatmapVisuals();
        document.querySelectorAll('.Mediaplayer-gameplay, .Mediaplayer-gameplay-gpu').forEach(element => element.remove());
        document.querySelector('.Mediaplayer-title').textContent = 'Keine Musik ausgewählt';
        document.getElementById('Mediaplayer-arthur-id').textContent = '—';
        Nutzerspeicher.setSetting('mediaplayerCurrentTrack', null);
        await this.syncBeatmapWallpaper();
        this.renderPlaylist();
    },

    targetVolume() {
        const master = Nutzerspeicher.audioSetting('musicVolume');
        const player = Nutzerspeicher.audioSetting('playerVolume');
        return master * player / 10000;
    },

    effectiveTargetVolume() {
        const player = Nutzerspeicher.audioSetting('playerVolume');
        const inactiveMaster = Nutzerspeicher.audioSetting('inactiveVolume');
        const activeVolume = this.targetVolume();
        const inactiveVolume = inactiveMaster * player / 10000;
        return activeVolume + (inactiveVolume - activeVolume) * this.backgroundVolumeFactor;
    },

    readAudioVolume(audio) {
        if (audio === this.audio && this.gainNode) return this.gainNode.gain.value;
        if (audio.visualizerNodes) return audio.visualizerNodes.gain.gain.value;
        return audio.volume;
    },

    setAudioVolume(audio, value) {
        const volume = Math.max(0, Math.min(1, Number(value) || 0));
        if (audio === this.audio && this.gainNode) this.gainNode.gain.value = volume;
        else if (audio.visualizerNodes) audio.visualizerNodes.gain.gain.value = volume;
        else audio.volume = volume;
    },

    // „Musik effekt in-aktiv“: 'keine' oder 'gedaempft' (gleicher Tiefpass wie bei offenen Popups).
    inactiveEffect() {
        return Nutzerspeicher.getSetting('inactiveEffect', 'keine') === 'gedaempft' ? 'gedaempft' : 'keine';
    },

    setBackgroundDuck(hidden) {
        const destination = hidden ? 1 : 0;
        if (hidden) {
            RenderKern.stop('media-background-fade');
            this.backgroundFadeGeneration++;
            const previousTarget = this.effectiveTargetVolume();
            this.backgroundVolumeFactor = destination;
            const nextTarget = this.effectiveTargetVolume();
            const factor = previousTarget > 0 ? nextTarget / previousTarget : 1;
            if (this.crossfadeActive) {
                this.setAudioVolume(this.audio, this.readAudioVolume(this.audio) * factor);
                this.fadingPlayers.forEach(player => this.setAudioVolume(player, this.readAudioVolume(player) * factor));
            } else {
                this.setAudioVolume(this.audio, nextTarget);
                this.fadingPlayers.forEach(player => this.setAudioVolume(player, this.readAudioVolume(player) * factor));
            }
            if (this.crossfadeActive) {
                this.crossfadeOutgoingStart *= factor;
                this.crossfadeStartVolume = nextTarget;
            }
            return;
        }
        const start = this.backgroundVolumeFactor;
        const generation = ++this.backgroundFadeGeneration;
        const started = performance.now();
        let previousTarget = this.effectiveTargetVolume();
        const render = now => {
            if (generation !== this.backgroundFadeGeneration) return false;
            const progress = Math.min(1, (now - started) / 350);
            const smooth = progress * progress * (3 - 2 * progress);
            this.backgroundVolumeFactor = start + (destination - start) * smooth;
            const nextTarget = this.effectiveTargetVolume();
            if (!this.crossfadeActive) {
                if (!this.audio.volumeFadeActive) this.setAudioVolume(this.audio, nextTarget);
                const factor = previousTarget > 0 ? nextTarget / previousTarget : 1;
                this.fadingPlayers.forEach(player => this.setAudioVolume(player, this.readAudioVolume(player) * factor));
            }
            previousTarget = nextTarget;
            return progress < 1;
        };
        RenderKern.run('media-background-fade', render, { priority: 20, background: true });
    },

    fadeAudio(audio, target, seconds) {
        const resolveTarget = typeof target === 'function' ? target : () => target;
        const start = this.readAudioVolume(audio);
        const started = performance.now();
        const token = (audio.volumeFadeToken || 0) + 1;
        audio.volumeFadeToken = token;
        audio.volumeFadeActive = true;
        const tick = now => {
            if (audio.volumeFadeToken !== token) return false;
            if (audio.paused) {
                audio.volumeFadeActive = false;
                return false;
            }
            const progress = Math.min(1, (now - started) / (seconds * 1000));
            const smooth = progress * progress * (3 - 2 * progress);
            const destination = Math.max(0, Math.min(1, resolveTarget()));
            this.setAudioVolume(audio, start + (destination - start) * smooth);
            if (progress < 1) return true;
            audio.volumeFadeActive = false;
            return false;
        };
        if (seconds <= 0) {
            this.setAudioVolume(audio, resolveTarget());
            audio.volumeFadeActive = false;
            return;
        }
        if (!audio.renderFadeId) audio.renderFadeId = ++this.fadeTaskIds;
        RenderKern.run(`fade:${audio.renderFadeId}`, tick, { priority: 20, background: true });
    },

    fadePreviousAudio() {
        const previous = this.audio.cloneNode();
        const previousTime = this.audio.currentTime;
        previous.hidden = true;
        previous.volume = this.readAudioVolume(this.audio);
        this.attachFadeNodes(previous);
        document.body.appendChild(previous);
        this.fadingPlayers.add(previous);
        return new Promise(resolve => {
            let settled = false;
            const timeout = window.setTimeout(() => {
                this.stopFadeOutPlayer(previous);
                finish(null);
            }, 1500);
            const finish = player => {
                if (settled) return;
                settled = true;
                window.clearTimeout(timeout);
                if (!player) this.stopFadeOutPlayer(previous);
                resolve(player);
            };
            const start = () => {
                if (settled) return;
                try { previous.currentTime = previousTime; } catch {}
                previous.play().then(() => finish(previous)).catch(() => {
                    finish(null);
                });
            };
            previous.addEventListener('error', () => {
                finish(null);
            }, { once: true });
            if (previous.readyState >= 1) start();
            else previous.addEventListener('loadedmetadata', start, { once: true });
            previous.load();
        });
    },

    // Der ausblendende Player bekommt einen eigenen Analyser, damit der Visualizer beide Songs mischen kann.
    attachFadeNodes(player) {
        if (!this.audioContext || !this.analyser) return;
        try {
            const source = this.audioContext.createMediaElementSource(player);
            const analyser = this.audioContext.createAnalyser();
            analyser.fftSize = this.analyser.fftSize;
            analyser.smoothingTimeConstant = this.analyser.smoothingTimeConstant;
            analyser.minDecibels = this.analyser.minDecibels;
            analyser.maxDecibels = this.analyser.maxDecibels;
            const gain = this.audioContext.createGain();
            gain.gain.value = player.volume;
            player.volume = 1;
            source.connect(analyser);
            analyser.connect(gain);
            gain.connect(this.audioOutput());
            player.visualizerNodes = { source, analyser, gain, spectrum: null };
        } catch (error) {
            console.warn('[Mediaplayer] Crossfade-Player läuft ohne Visualizer-Anbindung:', error);
        }
    },

    crossfadePlayers(previous, seconds) {
        this.cancelCrossfade();
        this.crossfadeActive = true;
        const generation = this.crossfadeGeneration;
        const started = performance.now();
        this.crossfadeOutgoingStart = this.readAudioVolume(previous);
        this.crossfadeStartVolume = Math.max(0.001, this.effectiveTargetVolume());
        const render = now => {
            if (generation !== this.crossfadeGeneration || this.audio.paused) {
                this.crossfadeActive = false;
                return false;
            }
            if (previous.paused) {
                this.crossfadeActive = false;
                this.setAudioVolume(this.audio, this.effectiveTargetVolume());
                this.stopFadeOutPlayer(previous);
                return false;
            }
            const progress = Math.min(1, (now - started) / (seconds * 1000));
            // Equal-Power-Kurve mit weichem Ein- und Auslauf.
            const eased = progress * progress * (3 - 2 * progress);
            const angle = eased * Math.PI / 2;
            this.setAudioVolume(previous, this.crossfadeOutgoingStart * (this.effectiveTargetVolume() / this.crossfadeStartVolume) * Math.cos(angle));
            this.setAudioVolume(this.audio, this.effectiveTargetVolume() * Math.sin(angle));
            if (progress < 1) return true;
            this.crossfadeActive = false;
            this.setAudioVolume(this.audio, this.effectiveTargetVolume());
            this.stopFadeOutPlayer(previous);
            return false;
        };
        // Im Hintergrund weiterlaufen lassen, sonst bleibt ein Crossfade im versteckten Tab hängen.
        RenderKern.run('media-crossfade', render, { priority: 20, background: true });
    },

    cancelCrossfade() {
        this.crossfadeGeneration++;
        RenderKern.stop('media-crossfade');
        this.crossfadeActive = false;
    },

    stopFadeOutPlayer(player) {
        player.pause();
        if (player.visualizerNodes) {
            try {
                player.visualizerNodes.source.disconnect();
                player.visualizerNodes.gain.disconnect();
            } catch {}
            player.visualizerNodes = null;
        }
        player.removeAttribute('src');
        player.load();
        player.remove();
        this.fadingPlayers.delete(player);
    },

    stopFadeOutPlayers() {
        [...this.fadingPlayers].forEach(player => this.stopFadeOutPlayer(player));
    },

    /** vonSelbst: Das Lied ist zu Ende, niemand hat gedrückt. Warteschlange, Wiederholen und Listen: Musik_extras.js */
    step(direction, crossfadeSeconds = null, vonSelbst = false) {
        if (!this.tracks.length) return;
        const wahl = window.MusikExtras?.naechster(direction, vonSelbst);
        if (wahl === false) return;
        if (Number.isInteger(wahl)) { this.select(wahl, true, crossfadeSeconds); return; }
        if (Nutzerspeicher.getSetting('mediaplayerShuffle', false) && direction > 0) {
            let index = this.currentIndex;
            if (this.tracks.length > 1) while (index === this.currentIndex) index = Math.floor(Math.random() * this.tracks.length);
            this.select(index, true, crossfadeSeconds);
            return;
        }
        this.select(this.currentIndex + direction, true, crossfadeSeconds);
    },

    togglePlayback() {
        if (this.audio.paused) {
            if (this.currentIndex < 0 && this.tracks.length) this.select(0, true);
            else {
                this.updateVolume();
                this.audio.play().catch(() => {});
            }
        } else {
            this.audio.pause();
            this.cancelCrossfade();
            this.stopFadeOutPlayers();
            this.updateVolume();
        }
    },

    renderPlayButton(playing) {
        const button = document.querySelector('[data-player-toggle]');
        const icon = document.querySelector('[data-player-toggle-icon]');
        if (!button || !icon) return;
        button.setAttribute('aria-label', playing ? 'Pause' : 'Abspielen');
        icon.src = playing ? '/Res/Bild/Icon/Mediaplayer/pause_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg' : '/Res/Bild/Icon/Mediaplayer/play_arrow_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg';
    },

    renderTime() {
        const format = seconds => Number.isFinite(seconds) ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : '0:00';
        const counter = document.getElementById('playing-counter');
        if (counter) counter.textContent = `${format(this.audio.currentTime)} | ${format(this.audio.duration)}`;
    },

    setStatus(message) {
        const title = document.querySelector('.Mediaplayer-title');
        if (title && !this.tracks.length) {
            title.textContent = message;
            this.updateTitleScroll();
        }
    },

    updateTitleScroll() {
        const title = document.querySelector('.Mediaplayer-title');
        if (!title) return;
        title.classList.remove('is-overflowing');
        title.style.removeProperty('--title-scroll-distance');
        requestAnimationFrame(() => {
            const clipWidth = title.parentElement?.clientWidth ?? title.clientWidth;
            const distance = title.scrollWidth - clipWidth;
            if (distance <= 4) return;
            title.style.setProperty('--title-scroll-distance', `${distance}px`);
            title.style.setProperty('--title-scroll-duration', `${Math.max(5, distance / 28)}s`);
            title.classList.add('is-overflowing');
        });
    },

    watchTitleSize() {
        const title = document.querySelector('.Mediaplayer-title');
        if (!title || typeof ResizeObserver === 'undefined') return;
        this.titleResizeObserver?.disconnect();
        this.titleResizeObserver = new ResizeObserver(() => this.updateTitleScroll());
        this.titleResizeObserver.observe(title);
        if (title.parentElement) this.titleResizeObserver.observe(title.parentElement);
    },

    // Ausgang über den Popup-Dämpfer (Soundeffekt.js), falls vorhanden.
    audioOutput() {
        return window.AudioMuffle?.attach(this.audioContext) || this.audioContext.destination;
    },

    async ensureAudioGraph() {
        if (!this.audioContext) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass) throw new Error('Web Audio wird von diesem Browser nicht unterstützt.');
            this.audioContext = new AudioContextClass();
        }
        // Erst verbinden, wenn der Kontext läuft: Ein Element an einem blockierten (suspended) Kontext wäre stumm.
        if (this.audioContext.state === 'suspended') await this.audioContext.resume();
        if (!this.analyser) {
            const source = this.audioContext.createMediaElementSource(this.audio);
            this.analyser = this.audioContext.createAnalyser();
            this.analyser.fftSize = 8192;
            this.analyser.smoothingTimeConstant = 0.6;
            this.analyser.minDecibels = -95;
            this.analyser.maxDecibels = -25;
            this.gainNode = this.audioContext.createGain();
            // Aktuelle Lautstärke übernehmen, damit es beim Umschalten (z. B. mitten im Fade) nicht kurz laut wird.
            this.gainNode.gain.value = this.audio.volume;
            source.connect(this.analyser);
            this.analyser.connect(this.gainNode);
            this.gainNode.connect(this.audioOutput());
            this.audio.volume = 1;
            this.updateVolume();
        }
    },

    VISUALIZER_OPTIONS: {
        autoFill: 'visualizerAutoFill',
        autoSens: 'visualizerAutoSens',
        materialYou: 'visualizerMaterialYou'
    },

    loadVisualizerConfig() {
        const percent = key => Math.max(0, Math.min(200, Number(Nutzerspeicher.getSetting(key, 100)) || 0)) / 100;
        const option = key => Nutzerspeicher.getSetting(this.VISUALIZER_OPTIONS[key], true) !== false;
        this.visualizerConfig = {
            enabled: Boolean(Nutzerspeicher.getSetting('visualizerEnabled', false)),
            autoFill: option('autoFill'),
            autoSens: option('autoSens'),
            materialYou: option('materialYou'),
            bass: percent('visualizerBass'),
            mid: percent('visualizerMid'),
            treble: percent('visualizerTreble')
        };
        if (!this.visualizerConfig.autoSens) this.visualizerState.sens = 1;
        this.visualizerState.colors = null;
        this.visualizerState.bins = new Map();
        return this.visualizerConfig;
    },

    applyVisualizerSettings() {
        const config = this.loadVisualizerConfig();
        const enabled = config.enabled;
        const placement = Nutzerspeicher.getSetting('visualizerPlacement', 'player');
        const player = document.querySelector('[data-visualizer-player]');
        const desktop = document.querySelector('[data-visualizer-desktop]');
        const desktopSide = this.VISUALIZER_DESKTOP_SIDES[Nutzerspeicher.getSetting('visualizerDesktopSide', 'bottom')]
            ? Nutzerspeicher.getSetting('visualizerDesktopSide', 'bottom')
            : 'bottom';
        const activeSides = this.VISUALIZER_DESKTOP_SIDES[desktopSide];
        if (player) player.hidden = !enabled || placement !== 'player';
        if (desktop) {
            desktop.hidden = !enabled || placement !== 'desktop';
            desktop.querySelectorAll('canvas[data-visualizer-side]').forEach(canvas => {
                const active = activeSides.includes(canvas.dataset.visualizerSide);
                canvas.hidden = !active;
                if (!active) this.clearVisualizerCanvas(canvas);
            });
        }
        const sideControl = document.querySelector('[data-visualizer-desktop-side-control]');
        if (sideControl) sideControl.hidden = placement !== 'desktop';
        const sideSelect = document.querySelector('[data-visualizer-desktop-side]');
        if (sideSelect) {
            sideSelect.value = desktopSide;
            sideSelect.disabled = !enabled;
        }
        const button = document.querySelector('[data-visualizer-toggle]');
        if (button) {
            button.setAttribute('aria-pressed', String(enabled));
            const label = button.querySelector('span');
            if (label) label.textContent = enabled ? 'An' : 'Aus';
        }
        document.querySelectorAll('[data-visualizer-option]').forEach(optionButton => {
            const active = Boolean(config[optionButton.dataset.visualizerOption]);
            optionButton.setAttribute('aria-pressed', String(active));
            optionButton.disabled = !enabled;
            const label = optionButton.querySelector('span');
            if (label) label.textContent = active ? 'An' : 'Aus';
        });
        document.querySelectorAll('.Visualizer-eq-slider').forEach(slider => { slider.disabled = !enabled; });
        const select = document.querySelector('[data-visualizer-placement]');
        if (select) select.value = placement;
        if (enabled) {
            this.ensureAudioGraph().then(() => this.drawVisualizer()).catch(error => console.warn('[Mediaplayer] Visualizer wartet auf Wiedergabe:', error));
        } else {
            RenderKern.stop('visualizer');
            this.visualizerState.heights = new Map();
            document.querySelectorAll('[data-visualizer-player] canvas, [data-visualizer-desktop] canvas').forEach(canvas => this.clearVisualizerCanvas(canvas));
        }
    },

    clearVisualizerCanvas(canvas) {
        if (window.AstrieRender) AstrieRender.clearCanvas(canvas);
        else canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
    },

    // Gewichtung von Bass (< ~250 Hz), Mitten und Höhen (> ~4 kHz) mit weichen Übergängen.
    visualizerBandGain(frequency) {
        const config = this.visualizerConfig;
        const smoothstep = (edge0, edge1, x) => {
            const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
            return t * t * (3 - 2 * t);
        };
        const octave = Math.log2(Math.max(1, frequency));
        const toMid = smoothstep(Math.log2(250) - 0.6, Math.log2(250) + 0.6, octave);
        const toTreble = smoothstep(Math.log2(4000) - 0.6, Math.log2(4000) + 0.6, octave);
        return config.bass * (1 - toMid) + config.mid * (toMid - toTreble) + config.treble * toTreble;
    },

    // Logarithmische Aufteilung der FFT-Bins auf die Bars (wird nur bei Größen-/Einstellungsänderung neu berechnet).
    visualizerBins(count) {
        const state = this.visualizerState;
        const sampleRate = this.audioContext.sampleRate;
        const cached = state.bins.get(count);
        if (cached && cached.sampleRate === sampleRate) return cached;
        const binHz = sampleRate / this.analyser.fftSize;
        const binCount = this.analyser.frequencyBinCount;
        const minFrequency = 30;
        const maxFrequency = Math.min(16000, sampleRate / 2);
        const ratio = maxFrequency / minFrequency;
        const bars = [];
        for (let index = 0; index < count; index++) {
            const low = minFrequency * ratio ** (index / count);
            const high = minFrequency * ratio ** ((index + 1) / count);
            const center = Math.sqrt(low * high);
            const from = Math.min(binCount - 1, Math.floor(low / binHz));
            const to = Math.min(binCount - 1, Math.max(from, Math.ceil(high / binHz) - 1));
            bars.push({ from, to, exact: center / binHz, narrow: high - low < binHz, gain: this.visualizerBandGain(center) });
        }
        const entry = { count, sampleRate, bars };
        state.bins.set(count, entry);
        return entry;
    },

    visualizerFill(context, length) {
        const stops = this.visualizerStops();
        if (!stops) return null;
        const gradient = context.createLinearGradient(0, 0, length, 0);
        stops.forEach((color, index, list) => gradient.addColorStop(index / (list.length - 1), color));
        return gradient;
    },

    // Farbverlauf des Visualizers (Material You) oder null für die Regenbogen-Standardfarben.
    visualizerStops() {
        const state = this.visualizerState;
        const useMaterial = this.visualizerConfig.materialYou && document.documentElement.classList.contains('material-you-enabled');
        // Material-You-Farben regelmäßig neu lesen, damit Live-Hintergründe die Palette mitnehmen.
        if (!state.colors || state.colors.material !== useMaterial || state.colorFrame++ > 60) {
            state.colorFrame = 0;
            let stops = null;
            if (useMaterial) {
                const style = getComputedStyle(document.documentElement);
                const read = (name, fallback) => style.getPropertyValue(name).trim() || fallback;
                stops = [
                    read('--material-you-tertiary', '#9dc9ee'),
                    read('--material-you-primary', '#bd82eb'),
                    read('--material-you-secondary', '#e5a9cf')
                ];
            }
            state.colors = { material: useMaterial, stops };
        }
        return state.colors.stops;
    },

    // Zeichnet in ein "logisches" Koordinatensystem: Länge = Frequenzachse, Dicke = Bar-Höhe, Basis unten.
    // Die Transformation dreht/spiegelt das passend für unten, oben, links und rechts.
    visualizerTransform(side, width, height) {
        switch (side) {
            case 'top': return [1, 0, 0, -1, 0, height];
            case 'left': return [0, -1, -1, 0, width, height];
            case 'right': return [0, -1, 1, 0, 0, height];
            default: return [1, 0, 0, 1, 0, 0];
        }
    },

    drawVisualizer() {
        if (!this.visualizerConfig) this.loadVisualizerConfig();
        if (!this.visualizerConfig.enabled || !this.analyser) return;
        if (RenderKern.isActive('visualizer')) return;
        const state = this.visualizerState;
        let spectrum = null;
        const render = time => {
            const config = this.visualizerConfig;
            if (!config.enabled) return false;
            // Desktop-Balken unter einer Vollbild-Unschärfe (offene Einstellungen …) nicht neu zeichnen: Jedes Bild dort
            // zwänge den Browser, den ganzen Bildschirm neu weichzuzeichnen. Die Schleife läuft weiter (true) und zeichnet,
            // sobald die Ebene wieder zu ist.
            const verdeckt = Boolean(window.AstrieRender?.verdeckt?.());
            const alle = [...document.querySelectorAll('[data-visualizer-player]:not([hidden]) canvas, [data-visualizer-desktop]:not([hidden]) canvas:not([hidden])')];
            const canvases = alle
                .filter(canvas => {
                    if (verdeckt && canvas.closest('[data-visualizer-desktop]')) return false;
                    const size = this.visualizerCanvasSize(canvas);
                    return size.width && size.height;
                });
            if (!canvases.length) return verdeckt && alle.length > 0;

            const dpr = window.devicePixelRatio || 1;
            const gap = Math.max(1, Math.round(2 * dpr));
            const layouts = canvases.map(canvas => {
                // Canvas an die echte Anzeigegröße anpassen, damit die Bars scharf sind und die Fläche füllen.
                const size = this.visualizerCanvasSize(canvas);
                const width = Math.round(size.width * dpr);
                const height = Math.round(size.height * dpr);
                if (canvas.width !== width || canvas.height !== height) {
                    canvas.width = width;
                    canvas.height = height;
                }
                const side = canvas.dataset.visualizerSide || 'bottom';
                const vertical = side === 'left' || side === 'right';
                const length = vertical ? height : width;
                const thickness = vertical ? width : height;
                const maxBars = window.RenderQualitaet ? RenderQualitaet.profile().visualizerMaxBars : 256;
                const count = config.autoFill
                    ? Math.max(12, Math.min(maxBars, Math.floor((length + gap) / (Math.round(7 * dpr) + gap))))
                    : Math.min(48, maxBars);
                return { canvas, side, width, height, length, thickness, count, barWidth: Math.max(1, (length - gap * (count - 1)) / count) };
            });

            if (!spectrum || spectrum.length !== this.analyser.frequencyBinCount) spectrum = new Float32Array(this.analyser.frequencyBinCount);
            const paused = this.audio.paused;
            const delta = state.lastTime ? Math.min(0.1, (time - state.lastTime) / 1000) : 1 / 60;
            state.lastTime = time;
            const fall = 1.6 * delta;
            const range = this.analyser.maxDecibels - this.analyser.minDecibels;
            const normalize = decibels => Number.isFinite(decibels) ? Math.max(0, (decibels - this.analyser.minDecibels) / range) : 0;
            const sample = (data, bar) => {
                if (bar.narrow) {
                    const lower = Math.min(data.length - 2, Math.floor(bar.exact));
                    const mix = bar.exact - lower;
                    return normalize(data[lower]) * (1 - mix) + normalize(data[lower + 1]) * mix;
                }
                let peak = 0;
                for (let bin = bar.from; bin <= bar.to; bin++) peak = Math.max(peak, normalize(data[bin]));
                return peak;
            };

            // Während eines Crossfades beide Songs nach ihrer aktuellen Lautstärke (Leistung) mischen.
            const sources = [];
            if (!paused) {
                this.analyser.getFloatFrequencyData(spectrum);
                const mixing = this.crossfadeActive || this.audio.volumeFadeActive || this.fadingPlayers.size > 0;
                const target = mixing ? this.effectiveTargetVolume() : 0;
                const weightOf = player => target > 0.0001
                    ? Math.min(1, (this.readAudioVolume(player) / target) ** 2)
                    : (player === this.audio ? 1 : 0);
                sources.push({ data: spectrum, weight: mixing ? weightOf(this.audio) : 1 });
                if (mixing) {
                    this.fadingPlayers.forEach(player => {
                        const nodes = player.visualizerNodes;
                        if (!nodes || player.paused) return;
                        if (!nodes.spectrum) nodes.spectrum = new Float32Array(nodes.analyser.frequencyBinCount);
                        nodes.analyser.getFloatFrequencyData(nodes.spectrum);
                        sources.push({ data: nodes.spectrum, weight: weightOf(player) });
                    });
                }
            }

            // Bar-Werte einmal pro benötigter Bar-Anzahl berechnen (oben + unten teilen sich dieselben Werte).
            let overshoot = false;
            let loudest = 0;
            let tallest = 0;
            const usedCounts = new Set(layouts.map(layout => layout.count));
            [...state.heights.keys()].forEach(count => { if (!usedCounts.has(count)) state.heights.delete(count); });
            usedCounts.forEach(count => {
                const { bars } = this.visualizerBins(count);
                let heights = state.heights.get(count);
                if (!heights) state.heights.set(count, heights = new Float32Array(count));
                for (let index = 0; index < count; index++) {
                    let value = 0;
                    const bar = bars[index];
                    for (const source of sources) {
                        if (source.weight > 0.001) value += sample(source.data, bar) * source.weight;
                    }
                    value *= bar.gain * state.sens;
                    if (value > 1) overshoot = true;
                    loudest = Math.max(loudest, value);
                    value = Math.min(1, value);
                    // Schwerkraft: Bars springen hoch, fallen aber weich wieder runter.
                    const previous = heights[index];
                    heights[index] = value >= previous ? value : Math.max(value, previous - fall);
                    tallest = Math.max(tallest, heights[index]);
                }
            });

            // Autosens (wie bei cava): Empfindlichkeit sinkt, sobald Bars oben anschlagen, und steigt langsam wieder.
            if (config.autoSens && !paused) {
                if (overshoot) state.sens *= Math.pow(0.97, delta * 60); // 0,97 pro Frame bei 60 Hz, auf jeder Bildrate gleich schnell
                else if (loudest > 0.05) state.sens *= 1 + 0.12 * delta;
                state.sens = Math.max(0.15, Math.min(2.5, state.sens));
            } else if (!config.autoSens) {
                state.sens = 1;
            }

            const stopping = paused && tallest < 0.002;
            const gpu = Boolean(window.AstrieRender?.useGpu());
            layouts.forEach(layout => {
                // Web-Render „Astrie framework“: alle Balken in einem GPU-Draw-Call.
                const surface = window.AstrieRender
                    ? AstrieRender.barCanvas(layout.canvas, gpu)
                    : { canvas: layout.canvas, context: layout.canvas.getContext('2d') };
                if (surface.layer) {
                    if (stopping) return surface.layer.clear();
                    surface.layer.draw({
                        width: layout.width,
                        height: layout.height,
                        transform: this.visualizerTransform(layout.side, layout.width, layout.height),
                        count: layout.count,
                        barWidth: layout.barWidth,
                        gap,
                        thickness: layout.thickness,
                        length: layout.length,
                        heights: state.heights.get(layout.count),
                        minHeight: 0.5,
                        colors: this.visualizerStops(),
                        axis: 'length'
                    });
                    return;
                }
                const context = surface.context;
                if (!context) return;
                context.setTransform(1, 0, 0, 1, 0, 0);
                context.clearRect(0, 0, layout.width, layout.height);
                if (stopping) return;
                context.setTransform(...this.visualizerTransform(layout.side, layout.width, layout.height));
                const heights = state.heights.get(layout.count);
                const gradient = this.visualizerFill(context, layout.length);
                if (gradient) context.fillStyle = gradient;
                for (let index = 0; index < layout.count; index++) {
                    const height = heights[index] * layout.thickness;
                    if (height < 0.5) continue;
                    if (!gradient) context.fillStyle = `hsl(${260 + index / layout.count * 80} 85% 78%)`;
                    context.fillRect(index * (layout.barWidth + gap), layout.thickness - height, layout.barWidth, height);
                }
                context.setTransform(1, 0, 0, 1, 0, 0);
            });

            if (stopping) {
                state.lastTime = 0;
                return false;
            }
            return true;
        };
        RenderKern.run('visualizer', render, { priority: 60 });
    },

    // Canvas-Größe über ResizeObserver statt clientWidth pro Frame (vermeidet erzwungenes Layout).
    visualizerCanvasSize(canvas) {
        let size = this.visualizerSizes.get(canvas);
        if (size && this.visualizerResizeObserver) return size;
        size = { width: canvas.clientWidth, height: canvas.clientHeight };
        this.visualizerSizes.set(canvas, size);
        if (typeof ResizeObserver !== 'undefined') {
            if (!this.visualizerResizeObserver) {
                this.visualizerResizeObserver = new ResizeObserver(entries => entries.forEach(entry => {
                    const box = entry.contentBoxSize?.[0];
                    this.visualizerSizes.set(entry.target, box
                        ? { width: box.inlineSize, height: box.blockSize }
                        : { width: entry.contentRect.width, height: entry.contentRect.height });
                }));
            }
            this.visualizerResizeObserver.observe(canvas);
        }
        return size;
    },

    setVisualizerBand(band, value) {
        if (!this.visualizerConfig) this.loadVisualizerConfig();
        this.visualizerConfig[band] = Math.max(0, Math.min(200, Number(value) || 0)) / 100;
        this.visualizerState.bins = new Map();
    },

    attachSettingsControls() {
        const optionButtons = document.querySelectorAll('[data-osu-setting]');
        const renderOptions = () => {
            const options = Nutzerspeicher.getSetting('osuOptions', {});
            optionButtons.forEach(button => {
                const key = button.dataset.osuSetting;
                const enabled = Boolean(options[key]);
                const master = key === 'enabled';
                button.disabled = (!master && !options.enabled)
                    || (key === 'gameplay_autoplay_standard' && !options.gameplay_standard);
                button.setAttribute('aria-pressed', String(enabled));
                const label = button.querySelector('span');
                if (label) label.textContent = enabled ? 'An' : 'Aus';
            });
            if (this.currentIndex >= 0 && this.tracks[this.currentIndex].type === 'osu') this.applyBeatmap(this.tracks[this.currentIndex]);
        };
        optionButtons.forEach(button => {
            if (button.dataset.bound) return;
            button.dataset.bound = 'true';
            button.addEventListener('click', () => {
                const options = Nutzerspeicher.getSetting('osuOptions', {});
                const key = button.dataset.osuSetting;
                options[key] = !options[key];
                if (key === 'enabled' && !options.enabled) {
                    options.autoEffects = false;
                    options.video = false;
                    options.storyboard = false;
                    options.starFountains = false;
                    options.kiaiFlash = false;
                    options.kiaiSound = false;
                    options.sterneTanzen = false;
                    options.gameplay_standard = false;
                    options.gameplay_autoplay_standard = false;
                    options['wallpaper-override'] = false;
                }
                Nutzerspeicher.setSetting('osuOptions', options);
                Osu.invalidateOptions();
                renderOptions();
                this.gameplayElements.clear();
                this.gameplaySliderPaths.clear();
                this.gameplaySliderBalls.clear();
                this.gameplayWindowIndex = 0;
                this.activeGameplaySliders.clear();
                document.querySelector('.Mediaplayer-gameplay')?.replaceChildren();
                this.renderBeatmapGameplay();
                this.syncBeatmapWallpaper();
                this.startGameplayLoop();
                if (['enabled', 'storyboard', 'autoEffects'].includes(key)) this.startStoryboard(this.tracks[this.currentIndex]);
            });
        });
        renderOptions();
        this.attachOsuSkinControls();

        const inactiveToggle = document.querySelector('[data-inactive-effect-toggle]');
        if (inactiveToggle && !inactiveToggle.dataset.bound) {
            inactiveToggle.dataset.bound = 'true';
            const renderInactive = () => {
                const muffled = this.inactiveEffect() === 'gedaempft';
                inactiveToggle.setAttribute('aria-pressed', String(muffled));
                const status = inactiveToggle.querySelector('span');
                if (status) status.textContent = muffled ? 'Gedämpft' : 'Keine';
            };
            inactiveToggle.addEventListener('click', () => {
                Nutzerspeicher.setSetting('inactiveEffect', this.inactiveEffect() === 'gedaempft' ? 'keine' : 'gedaempft');
                window.AudioMuffle?.syncInactive();
                renderInactive();
            });
            renderInactive();
        }

        const crossfadeToggle = document.querySelector('[data-crossfade-toggle]');
        const crossfadeSlider = document.getElementById('crossfaded-id');
        const crossfadeOutput = document.getElementById('crossfaded-nummer');
        if (crossfadeToggle && !crossfadeToggle.dataset.bound) {
            crossfadeToggle.dataset.bound = 'true';
            const renderCrossfade = () => {
                const enabled = Boolean(Nutzerspeicher.getSetting('crossfadeEnabled', false));
                crossfadeToggle.setAttribute('aria-pressed', String(enabled));
                const status = crossfadeToggle.querySelector('span');
                if (status) status.textContent = enabled ? 'An' : 'Aus';
                if (crossfadeSlider) crossfadeSlider.disabled = !enabled;
            };
            crossfadeToggle.addEventListener('click', () => {
                const enabled = !Nutzerspeicher.getSetting('crossfadeEnabled', false);
                Nutzerspeicher.setSetting('crossfadeEnabled', enabled);
                if (!enabled) {
                    this.cancelCrossfade();
                    this.stopFadeOutPlayers();
                    this.updateVolume();
                }
                renderCrossfade();
            });
            renderCrossfade();
        }

        const visualizerToggle = document.querySelector('[data-visualizer-toggle]');
        const visualizerPlacement = document.querySelector('[data-visualizer-placement]');
        if (visualizerToggle && !visualizerToggle.dataset.bound) {
            visualizerToggle.dataset.bound = 'true';
            visualizerToggle.addEventListener('click', async () => {
                const enabled = !Nutzerspeicher.getSetting('visualizerEnabled', false);
                Nutzerspeicher.setSetting('visualizerEnabled', enabled);
                this.applyVisualizerSettings();
                if (enabled) {
                    try { await this.ensureAudioGraph(); this.drawVisualizer(); }
                    catch (error) { console.warn('[Mediaplayer] Visualizer konnte nicht gestartet werden:', error); }
                }
            });
        }
        document.querySelectorAll('[data-visualizer-option]').forEach(optionButton => {
            if (optionButton.dataset.bound) return;
            optionButton.dataset.bound = 'true';
            optionButton.addEventListener('click', () => {
                const key = this.VISUALIZER_OPTIONS[optionButton.dataset.visualizerOption];
                if (!key) return;
                Nutzerspeicher.setSetting(key, Nutzerspeicher.getSetting(key, true) === false);
                this.applyVisualizerSettings();
            });
        });
        const visualizerSide = document.querySelector('[data-visualizer-desktop-side]');
        if (visualizerSide && !visualizerSide.dataset.bound) {
            visualizerSide.dataset.bound = 'true';
            visualizerSide.addEventListener('change', () => {
                Nutzerspeicher.setSetting('visualizerDesktopSide', visualizerSide.value);
                this.applyVisualizerSettings();
            });
        }
        if (visualizerPlacement && !visualizerPlacement.dataset.bound) {
            visualizerPlacement.dataset.bound = 'true';
            visualizerPlacement.addEventListener('change', () => {
                Nutzerspeicher.setSetting('visualizerPlacement', visualizerPlacement.value);
                this.applyVisualizerSettings();
                this.drawVisualizer();
            });
        }
        this.applyVisualizerSettings();

        const sliders = [
            ['Audio-slider-id', 'playerVolume', 'Audio-nummer', Nutzerspeicher.AUDIO_DEFAULTS.playerVolume, () => this.updateVolume()],
            ['crossfaded-id', 'crossfadeSeconds', 'crossfaded-nummer', 8, value => {}],
            ['osu-betamap-hitsound-id', 'osuHitsoundVolume', 'osu-beatmap-hitsounds-nummer', 24, value => Osu.setHitsoundVolume(value)],
            ['osu-hintergrund-dim-id', 'osuHintergrundDim', 'osu-hintergrund-dim-nummer', this.HINTERGRUND_DIM, () => this.applyGameplayHintergrund()],
            ['osu-hintergrund-blur-id', 'osuHintergrundBlur', 'osu-hintergrund-blur-nummer', 0, () => this.applyGameplayHintergrund(), ' px'],
            ['Visualizer-bass-id', 'visualizerBass', 'Visualizer-bass-nummer', 100, value => this.setVisualizerBand('bass', value)],
            ['Visualizer-mid-id', 'visualizerMid', 'Visualizer-mid-nummer', 100, value => this.setVisualizerBand('mid', value)],
            ['Visualizer-treble-id', 'visualizerTreble', 'Visualizer-treble-nummer', 100, value => this.setVisualizerBand('treble', value)]
        ];
        Osu.bindSettings();
        sliders.forEach(([id, key, outputId, fallback, apply, einheit = '%']) => {
            const slider = document.getElementById(id);
            const output = document.getElementById(outputId);
            if (!slider || slider.dataset.bound) return;
            slider.dataset.bound = 'true';
            const value = Math.max(Number(slider.min) || 0, Math.min(Number(slider.max) || 100, Number(Nutzerspeicher.getSetting(key, fallback))));
            slider.value = String(value);
            if (key === 'crossfadeSeconds') Nutzerspeicher.setSetting(key, value);
            if (output) output.textContent = key === 'crossfadeSeconds' ? `${value} Sekunden` : `${value}${einheit}`;
            apply(value);
            slider.addEventListener('input', () => {
                const next = Number(slider.value);
                if (output) output.textContent = key === 'crossfadeSeconds' ? `${next} Sekunden` : `${next}${einheit}`;
                // Erst speichern, dann anwenden (applyGameplayHintergrund liest den gespeicherten Wert)
                Nutzerspeicher.setSetting(key, next);
                apply(next);
            });
        });
    },

    attachOsuSkinControls() {
        const input = document.querySelector('[data-osu-skin-upload]');
        const uploadButton = document.querySelector('[data-osu-skin-upload-button]');
        const defaultButton = document.querySelector('[data-osu-skin-default]');
        if (uploadButton && input && !uploadButton.dataset.bound) {
            uploadButton.dataset.bound = 'true';
            uploadButton.addEventListener('click', () => input.click());
        }
        if (defaultButton && !defaultButton.dataset.bound) {
            defaultButton.dataset.bound = 'true';
            defaultButton.addEventListener('click', () => this.selectOsuSkin(''));
        }
        if (input && !input.dataset.bound) {
            input.dataset.bound = 'true';
            input.addEventListener('change', async () => {
                const file = input.files?.[0];
                input.value = '';
                if (!file) return;
                try {
                    await this.importOsuSkin(file);
                    window.ReleaseNotifications?.notify('osu!-Skin installiert', 'Der Skin wird für Kreise, Slider, Cursor und verfügbare Hitsounds verwendet.', 'notification-done');
                } catch (error) {
                    console.error('[Mediaplayer] osu!-Skin konnte nicht importiert werden:', error);
                    window.ReleaseNotifications?.notify('Skin-Upload fehlgeschlagen', error.message || 'Die Datei ist kein lesbarer osu!-Skin.', 'notification-error');
                }
            });
        }

        if (!this.skinsLoaded && !this.skinLoadPromise) {
            this.skinLoadPromise = this.readOsuSkins()
                .then(skins => {
                    this.skins = skins;
                    this.activeSkin = skins.find(skin => skin.id === Nutzerspeicher.getSetting('osuSkinId', '')) || null;
                    this.skinsLoaded = true;
                    const track = this.tracks[this.currentIndex];
                    if (track?.type === 'osu') Osu.preload(track);
                    this.renderOsuSkins();
                    this.renderBeatmapGameplay();
                })
                .catch(error => console.warn('[Mediaplayer] osu!-Skins konnten nicht geladen werden:', error))
                .finally(() => { this.skinLoadPromise = null; });
        } else {
            this.renderOsuSkins();
        }
    },

    async importOsuSkin(file) {
        if (this.skinLoadPromise) await this.skinLoadPromise;
        const entries = await this.extractZip(file);
        const findImage = name => entries.find(entry => {
            const basename = entry.name.toLowerCase().split('/').pop();
            return basename === `${name}.png` || basename === `${name}@2x.png`;
        })?.blob || null;
        const hitcircle = findImage('hitcircle');
        if (!hitcircle) throw new Error('Im Skin fehlt hitcircle.png.');

        const config = entries.find(entry => entry.name.toLowerCase().endsWith('skin.ini'));
        const configText = config ? await config.blob.text() : '';
        const configuredName = configText.match(/^Name\s*:\s*(.+)$/mi)?.[1]?.trim();
        const skinConfig = Osu.parseSkinConfig(configText);
        // Combo-Zahlen (default-0 … default-9 bzw. der Prefix aus der skin.ini), @2x bevorzugt.
        const numberPrefix = skinConfig.hitCirclePrefix.toLowerCase().replace(/\\/g, '/').replace(/^\.?\//, '');
        const findNumber = digit => {
            const match = suffix => entries.find(entry => {
                const path = entry.name.toLowerCase().replace(/\\/g, '/');
                const target = `${numberPrefix}-${digit}${suffix}.png`;
                return path === target || path.endsWith(`/${target}`);
            });
            const hd = match('@2x');
            if (hd) return { blob: hd.blob, scale: 2 };
            const sd = match('');
            return sd ? { blob: sd.blob, scale: 1 } : null;
        };
        const numbers = Array.from({ length: 10 }, (_, digit) => findNumber(digit));
        const hitSounds = {};
        entries.forEach(entry => {
            const basename = entry.name.toLowerCase().split('/').pop();
            if (/^(normal|soft|drum)-(hitnormal|hitwhistle|hitfinish|hitclap|sliderslide|slidertick)\d*\.(wav|ogg)$/i.test(basename)) {
                hitSounds[basename] = entry.blob;
            }
        });
        // Alle Bilder und Töne für osu!standard (ohne taiko/mania/catch) samt skin.ini: Die native App zeichnet daraus
        // Slider-Ball, Umkehrpfeil, Urteile, Spinner, Score-Ziffern, HP-Leiste, Noten … Pfad klein, mit „/“.
        const dateien = {};
        entries.forEach(entry => {
            const pfad = entry.name.toLowerCase().replace(/\\/g, '/').replace(/^\.?\//, '');
            const name = pfad.split('/').pop();
            if (!/\.(png|jpg|jpeg|wav|ogg|mp3)$/.test(name) || /^(taiko|mania|fruit|lighting-l|pippidon)/.test(name)) return;
            dateien[pfad] = entry.blob;
        });
        // Derselbe Skin noch einmal importiert: der alte geht (die native App holt den neuen dann ganz)
        const gleich = this.skins.filter(alt => alt.name === (configuredName || file.name.replace(/\.(osk|zip)$/i, '')));
        for (const alt of gleich) {
            try { await this.deleteOsuSkin(alt.id); } catch { /* egal */ }
            this.skins = this.skins.filter(x => x.id !== alt.id);
        }
        const skin = {
            id: crypto.randomUUID(),
            name: configuredName || file.name.replace(/\.(osk|zip)$/i, ''),
            config: skinConfig,
            ini: configText,
            assets: {
                hitcircle,
                approachcircle: findImage('approachcircle'),
                hitcircleoverlay: findImage('hitcircleoverlay'),
                sliderfollowcircle: findImage('sliderfollowcircle'),
                cursor: findImage('cursor'),
                numbers: numbers.map(item => item?.blob || null),
                numberScales: numbers.map(item => item?.scale || 1),
                hitSounds,
                dateien
            },
            addedAt: Date.now()
        };

        await this.storeOsuSkin(skin);
        this.skins.push(skin);
        await this.selectOsuSkin(skin.id);
    },

    async selectOsuSkin(id) {
        this.activeSkin = this.skins.find(skin => skin.id === id) || null;
        Nutzerspeicher.setSetting('osuSkinId', this.activeSkin?.id || '');
        this.renderOsuSkins();
        this._gameplayNeuAufbauen();
        const track = this.tracks[this.currentIndex];
        if (track?.type === 'osu') Osu.preload(track);
    },

    // Kreise, Slider usw. frisch anlegen (nach einem Skin-Wechsel), ohne den Spielstand zu verlieren.
    _gameplayNeuAufbauen() {
        this.gameplayElements.clear();
        this.gameplaySliderPaths.clear();
        this.gameplaySliderBalls.clear();
        this.gameplayWindowIndex = 0;
        this.activeGameplaySliders.clear();
        document.querySelector('.Mediaplayer-gameplay')?.replaceChildren();
        this.renderBeatmapGameplay();
    },

    async removeOsuSkin(id) {
        const skin = this.skins.find(item => item.id === id);
        if (!skin) return;
        const confirmed = window.Popup
            ? await window.Popup.confirm(`osu!-Skin „${skin.name}“ entfernen?`, {
                title: 'Skin entfernen',
                type: 'warning',
                confirmLabel: 'Entfernen',
                danger: true
            })
            : window.confirm(`osu!-Skin „${skin.name}“ entfernen?`);
        if (!confirmed) return;
        try {
            await this.deleteOsuSkin(id);
            this.skins = this.skins.filter(item => item.id !== id);
            for (const [key, url] of this.skinObjectUrls) {
                if (key.startsWith(`${id}:`)) {
                    URL.revokeObjectURL(url);
                    this.skinObjectUrls.delete(key);
                }
            }
            this.skinNumberFonts.delete(id);
            if (this.activeSkin?.id === id) await this.selectOsuSkin('');
            else this.renderOsuSkins();
        } catch (error) {
            console.error('[Mediaplayer] osu!-Skin konnte nicht entfernt werden:', error);
        }
    },

    _skinAssetUrl(name) {
        const blob = this.activeSkin?.assets?.[name];
        if (!blob) return '';
        const key = `${this.activeSkin.id}:${name}`;
        if (!this.skinObjectUrls.has(key)) this.skinObjectUrls.set(key, URL.createObjectURL(blob));
        return this.skinObjectUrls.get(key);
    },

    // Zahlen-Bilder des aktiven Skins: einmal laden und ausmessen, danach sofort da (bis dahin null → Text).
    // Größe wie in osu!: Bildpixel (ohne @2x) relativ zu 128 px Kreisdurchmesser, mal 0,8.
    _skinNumbers() {
        const skin = this.activeSkin;
        const blobs = skin?.assets?.numbers;
        if (!Array.isArray(blobs) || !blobs.some(Boolean)) return null;
        let font = this.skinNumberFonts.get(skin.id);
        if (!font) {
            font = { ready: false, digits: [], overlap: Number(skin.config?.hitCircleOverlap ?? -2) || 0 };
            this.skinNumberFonts.set(skin.id, font);
            Promise.all(blobs.map((blob, digit) => {
                if (!blob) return null;
                const key = `${skin.id}:number-${digit}`;
                if (!this.skinObjectUrls.has(key)) this.skinObjectUrls.set(key, URL.createObjectURL(blob));
                const image = new Image();
                image.src = this.skinObjectUrls.get(key);
                const scale = skin.assets.numberScales?.[digit] || 1;
                return image.decode().then(
                    () => ({ image, url: image.src, width: image.naturalWidth / scale, height: image.naturalHeight / scale }),
                    () => null
                );
            })).then(digits => {
                font.digits = digits;
                font.ready = true;
            });
        }
        return font.ready ? font : null;
    },

    // Combo-Zahl (1, 2, 3 … ab jeder neuen Combo), einmal pro Beatmap ausgerechnet.
    _comboNumber(beatmap, index) {
        let numbers = this._comboNumbers.get(beatmap);
        if (!numbers) {
            const objects = beatmap?.hitObjects || [];
            numbers = new Uint32Array(objects.length);
            objects.forEach((object, i) => {
                numbers[i] = i && object.comboColorIndex === objects[i - 1].comboColorIndex ? numbers[i - 1] + 1 : 1;
            });
            if (beatmap) this._comboNumbers.set(beatmap, numbers);
        }
        return numbers[index] || index + 1;
    },

    // Zahl in den Kreis: mit den Skin-Bildern, sonst als Text. Zentriert wird per CSS.
    _fillHitNumber(element, value) {
        const font = this._skinNumbers();
        const digits = String(value).split('').map(Number);
        if (!font || digits.some(digit => !font.digits[digit])) {
            element.textContent = String(value);
            return;
        }
        element.classList.add('is-skinned');
        const unit = 0.8 / 128 * 100;
        digits.forEach((digit, i) => {
            const glyph = font.digits[digit];
            const image = document.createElement('img');
            image.alt = '';
            image.draggable = false;
            image.src = glyph.url;
            image.style.height = `calc(var(--osu-circle, .1) * ${(glyph.height * unit).toFixed(3)}cqw)`;
            if (i) image.style.marginLeft = `calc(var(--osu-circle, .1) * ${(-font.overlap * unit).toFixed(3)}cqw)`;
            element.append(image);
        });
    },

    renderOsuSkins() {
        const list = document.querySelector('[data-osu-skin-list]');
        const preview = document.querySelector('[data-osu-skin-preview]');
        const empty = document.querySelector('[data-osu-skin-empty]');
        const name = document.querySelector('[data-osu-skin-name]');
        const defaultButton = document.querySelector('[data-osu-skin-default]');
        if (name) name.textContent = this.activeSkin?.name || `Standard-Skin (${Osu.STANDARD_SKINS?.[Osu.standardSkin?.()]?.name || 'Material You'})`;
        if (defaultButton) defaultButton.setAttribute('aria-pressed', String(!this.activeSkin));
        const previewUrl = this._skinAssetUrl('hitcircle');
        if (preview) {
            preview.hidden = !previewUrl;
            if (previewUrl) preview.src = previewUrl;
        }
        if (empty) empty.hidden = Boolean(previewUrl);
        if (!list) return;

        list.replaceChildren();
        if (!this.skins.length) {
            const message = document.createElement('p');
            message.textContent = 'Noch keine Skins hochgeladen.';
            list.append(message);
            return;
        }

        this.skins.forEach(skin => {
            const row = document.createElement('div');
            row.className = 'osu-skin-row';
            const select = document.createElement('button');
            select.type = 'button';
            select.className = 'Placeholder-btn osu-skin-select';
            select.textContent = `${skin.name}${this.activeSkin?.id === skin.id ? ' · Aktiv' : ''}`;
            select.setAttribute('aria-pressed', String(this.activeSkin?.id === skin.id));
            select.addEventListener('click', () => this.selectOsuSkin(skin.id));

            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'osu-skin-remove';
            remove.textContent = 'Entfernen';
            remove.addEventListener('click', () => this.removeOsuSkin(skin.id));
            row.append(select, remove);
            list.append(row);
        });
    },

    updateVolume() {
        if (this.gainNode) this.audio.volume = 1;
        if (this.crossfadeActive) return;
        this.setAudioVolume(this.audio, this.effectiveTargetVolume());
    }
};

// osu!-Vorschau beim Drüberfahren über einen osu!-Song in der Playlist:
// Beatmap-Cover mit Farbverlauf, darauf laufen die Hitcircles ab der Preview-Stelle der Map.
// Immer lautlos (keine Treffersounds, die osu!-Engine wird nicht angefasst).
// Ist osu! oder „Hitcircles“ in den Einstellungen aus, zeigt die Karte nur das Cover.
const OsuPlaylistVorschau = {
    WIDTH: 288,
    HEIGHT: 162,
    SHOW_DELAY: 260,
    LOOP_MS: 9000,

    card: null,
    canvas: null,
    context: null,
    row: null,
    track: null,
    showTimer: 0,
    clock: 0,
    startTime: 0,
    images: new Map(),

    init() {
        document.addEventListener('pointerover', event => {
            if (event.pointerType === 'touch') return;
            const row = event.target.closest?.('.Mediaplayer-box-scroll .Mediaplayer-btn[data-track-id], .Mu-zeile[data-track-id]');
            if (!row || row === this.row) return;
            const track = Mediaplayer.tracks.find(item => item.id === row.dataset.trackId);
            if (track?.type !== 'osu' || !track.beatmap) return this.hide();
            this.row = row;
            window.clearTimeout(this.showTimer);
            // Ist schon eine Karte offen, direkt wechseln.
            if (this.track) this.show(row, track);
            else this.showTimer = window.setTimeout(() => this.show(row, track), this.SHOW_DELAY);
        });
        document.addEventListener('pointerout', event => {
            if (!this.row) return;
            const to = event.relatedTarget;
            if (to && this.row.contains(to)) return;
            // Direkt auf die nächste Zeile: das übernimmt pointerover (ohne Verzögerung).
            if (to?.closest?.('.Mediaplayer-box-scroll .Mediaplayer-btn[data-track-id], .Mu-zeile[data-track-id]')) return;
            this.hide();
        });
        document.addEventListener('scroll', event => {
            if (this.row && (event.target === document || event.target.contains?.(this.row))) this.hide();
        }, { capture: true, passive: true });
        document.addEventListener('pointerdown', () => this.hide(), { capture: true });
    },

    ensureCard() {
        if (this.card) return;
        this.card = document.createElement('div');
        this.card.className = 'Osu-hover-preview';
        this.card.setAttribute('aria-hidden', 'true');
        this.card.innerHTML = `
            <img class="Osu-hover-cover" alt="" decoding="async">
            <span class="Osu-hover-gradient"></span>
            <canvas class="Osu-hover-canvas"></canvas>
            <span class="Osu-hover-info">
                <span class="Osu-hover-title"></span>
                <span class="Osu-hover-sub"></span>
            </span>`;
        this.canvas = this.card.querySelector('canvas');
        document.body.append(this.card);
    },

    coverUrl(track) {
        const files = track.files || [];
        const wanted = (track.beatmap?.backgroundFilename || '').split('/').pop().toLowerCase();
        const cover = (wanted && files.find(asset => asset.name.toLowerCase().split('/').pop() === wanted))
            || files.find(asset => /\.(png|jpe?g|webp|gif)$/i.test(asset.name));
        return cover ? Mediaplayer.assetUrl(track, cover) : '/Res/Bild/Hintergrund/Default-Banner.png';
    },

    // Wo die Vorschau beginnt: PreviewTime der Map, sonst erster Kiai-Abschnitt, sonst ein Drittel der Map.
    previewStart(beatmap) {
        const objects = beatmap.hitObjects || [];
        if (beatmap.previewTime > 0) return beatmap.previewTime;
        const kiai = (beatmap.timingPoints || []).find(point => point.kiai);
        if (kiai) return kiai.time;
        return objects[Math.floor(objects.length / 3)]?.time || 0;
    },

    show(row, track) {
        if (!row.isConnected || row.checkVisibility?.() === false) return this.hide();
        this.ensureCard();
        this.track = track;
        const beatmap = track.beatmap;
        const card = this.card;
        const cover = card.querySelector('.Osu-hover-cover');
        const url = this.coverUrl(track);
        if (cover.getAttribute('src') !== url) cover.src = url;
        card.querySelector('.Osu-hover-title').textContent = track.title || beatmap.title || 'osu!-Beatmap';
        card.querySelector('.Osu-hover-sub').textContent = [
            beatmap.difficultyName && `[${beatmap.difficultyName}]`,
            beatmap.creator && `von ${beatmap.creator}`
        ].filter(Boolean).join(' ');
        const accent = Mediaplayer._comboColor(beatmap, { comboColorIndex: 0 });
        if (accent) card.style.setProperty('--osu-hover-accent', accent);
        else card.style.removeProperty('--osu-hover-accent');

        // Neben die Zeile setzen (rechts, sonst links), vertikal mittig und im Bild gehalten.
        const box = row.getBoundingClientRect();
        const gap = 12;
        let left = box.right + gap;
        let top = box.top + box.height / 2 - this.HEIGHT / 2;
        if (left + this.WIDTH > window.innerWidth - 8) left = box.left - this.WIDTH - gap;
        if (left < 8) {
            // Weder rechts noch links Platz (schmales Fenster): unter die Zeile.
            left = Math.min(window.innerWidth - this.WIDTH - 8, Math.max(8, box.left));
            top = box.bottom + gap;
        }
        top = Math.max(8, Math.min(window.innerHeight - this.HEIGHT - 8, top));
        card.style.left = `${Math.round(left)}px`;
        card.style.top = `${Math.round(top)}px`;
        card.classList.add('is-open');

        const options = Osu.options();
        const circles = Boolean(options.enabled && options.gameplay_standard && beatmap.mode === 0 && beatmap.hitObjects?.length);
        card.classList.toggle('has-circles', circles);
        RenderKern.stop('osu-hover-vorschau');
        if (!circles) return this.context?.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.startCircles(beatmap);
    },

    hide() {
        window.clearTimeout(this.showTimer);
        this.row = null;
        if (!this.track) return;
        this.track = null;
        RenderKern.stop('osu-hover-vorschau');
        this.card?.classList.remove('is-open');
    },

    startCircles(beatmap) {
        const density = Math.min(2, window.devicePixelRatio || 1);
        this.canvas.width = Math.round(this.WIDTH * density);
        this.canvas.height = Math.round(this.HEIGHT * density);
        this.context = this.canvas.getContext('2d');
        this.startTime = this.previewStart(beatmap) - Mediaplayer._beatmapApproachTime(beatmap);
        const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (reduced) return this.draw(beatmap, this.startTime + Mediaplayer._beatmapApproachTime(beatmap) * 0.6);
        let begin = 0;
        RenderKern.run('osu-hover-vorschau', time => {
            if (this.track?.beatmap !== beatmap) return false;
            if (!this.row?.isConnected) return this.hide(), false;
            if (!begin) begin = time;
            this.draw(beatmap, this.startTime + (time - begin) % this.LOOP_MS);
            return true;
        }, { priority: 60 });
    },

    // Bild aus dem aktiven Custom-Skin (oder null): wird einmal geladen und dann wiederverwendet.
    skinImage(name) {
        const url = Mediaplayer.activeSkin ? Mediaplayer._skinAssetUrl(name) : '';
        if (!url) return null;
        let image = this.images.get(url);
        if (!image) {
            image = new Image();
            image.decoding = 'async';
            image.src = url;
            this.images.set(url, image);
        }
        return image.complete && image.naturalWidth ? image : null;
    },

    // Spielfeld 512×384 wie in osu! mittig in die 16:9-Karte setzen.
    draw(beatmap, now) {
        const ctx = this.context;
        const { width, height } = this.canvas;
        ctx.clearRect(0, 0, width, height);
        const scale = Math.min(width / 640, height / 480);
        const offsetX = (width - 512 * scale) / 2;
        const offsetY = (height - 384 * scale) / 2 + 8 * scale;
        const x = value => offsetX + value * scale;
        const y = value => offsetY + value * scale;
        const approach = Mediaplayer._beatmapApproachTime(beatmap);
        const radius = Math.max(40, 108.8 - 8.96 * (beatmap.circleSize || 5)) / 2 * scale;
        const objects = beatmap.hitObjects;
        // Custom-Skin: dieselben Bilder und Farben wie im Mediaplayer.
        const skin = Mediaplayer.activeSkin;
        const config = skin?.config || {};
        const hitImage = this.skinImage('hitcircle');
        const overlayImage = this.skinImage('hitcircleoverlay');
        const approachImage = this.skinImage('approachcircle');
        const followImage = this.skinImage('sliderfollowcircle');
        const image = (source, cx, cy, size) => ctx.drawImage(source, cx - size / 2, cy - size / 2, size, size);

        // Sichtbare Objekte per Binärsuche finden, dann rückwärts zeichnen (frühere liegen oben).
        let low = 0;
        let high = objects.length;
        while (low < high) {
            const mid = (low + high) >> 1;
            if (objects[mid].endTime + 200 < now) low = mid + 1;
            else high = mid;
        }
        const visible = [];
        for (let index = low; index < objects.length && objects[index].time - now <= approach; index += 1) visible.push(index);

        if (!visible.length) return;
        const font = Mediaplayer._skinNumbers();
        const material = OsuMaterialSkin.aktiv();

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (let v = visible.length - 1; v >= 0; v -= 1) {
            const index = visible[v];
            const object = objects[index];
            const color = Mediaplayer._comboColor(beatmap, object);
            const untilHit = object.time - now;
            const fadeIn = Math.min(1, (approach - untilHit) / (approach * 0.35));
            const afterEnd = now - object.endTime;
            const alpha = Math.max(0, afterEnd > 0 ? 1 - afterEnd / 200 : fadeIn);
            if (alpha <= 0) continue;
            ctx.globalAlpha = alpha;

            if (object.kind === 'spinner' && material) {
                this.materialSpinner(ctx, x(256), y(192), OsuMaterialSkin.SPINNER_RADIUS * scale, color, Math.max(0, Math.min(1, (now - object.time) / Math.max(1, object.endTime - object.time))));
                continue;
            }
            if (object.kind === 'spinner') {
                const spin = Math.max(0, now - object.time) / 300;
                ctx.strokeStyle = '#fff';
                ctx.lineWidth = 3 * scale;
                ctx.beginPath();
                ctx.arc(x(256), y(192), 150 * scale, spin, spin + Math.PI * 1.6);
                ctx.stroke();
                continue;
            }

            if (object.kind === 'slider' && object.pathPoints?.length > 1 && material) {
                const path = new Path2D();
                object.pathPoints.forEach((point, i) => (i ? path.lineTo(x(point.x), y(point.y)) : path.moveTo(x(point.x), y(point.y))));
                const toene = OsuMaterialSkin.toene(color);
                ctx.strokeStyle = toene.t80;
                ctx.lineWidth = radius * 2;
                ctx.stroke(path);
                ctx.strokeStyle = toene.t30;
                ctx.lineWidth = radius * 1.7;
                ctx.stroke(path);
                ctx.globalAlpha = alpha * 0.8;
                ctx.strokeStyle = toene.kern;
                ctx.lineWidth = radius * 0.9;
                ctx.stroke(path);
                ctx.globalAlpha = alpha;
            } else if (object.kind === 'slider' && object.pathPoints?.length > 1) {
                const path = new Path2D();
                object.pathPoints.forEach((point, i) => (i ? path.lineTo(x(point.x), y(point.y)) : path.moveTo(x(point.x), y(point.y))));
                ctx.strokeStyle = config.sliderBorderColor || '#fff';
                ctx.lineWidth = radius * (skin ? 2.32 : 2);
                ctx.stroke(path);
                ctx.lineWidth = radius * (skin ? 1.76 : 1.7);
                if (config.sliderTrackColor) {
                    ctx.globalAlpha = alpha * .9;
                    ctx.strokeStyle = config.sliderTrackColor;
                    ctx.stroke(path);
                } else {
                    ctx.strokeStyle = 'rgb(20 20 30 / .85)';
                    ctx.stroke(path);
                    ctx.globalAlpha = alpha * .35;
                    ctx.strokeStyle = color;
                    ctx.stroke(path);
                }
                ctx.globalAlpha = alpha;
            }

            // Kopf (bzw. Sliderball, solange der Slider läuft)
            let headX = object.x;
            let headY = object.y;
            if (object.kind === 'slider' && untilHit < 0 && afterEnd < 0) {
                const elapsed = -untilHit;
                const spanDuration = Math.max(1, object.spanDuration);
                const span = Math.min(object.spanCount - 1, Math.floor(elapsed / spanDuration));
                let progress = Math.min(1, (elapsed - span * spanDuration) / spanDuration);
                if (span % 2) progress = 1 - progress;
                const point = Osu.pointOnPath(object.pathPoints, object.pathLength * progress, object.pathLength);
                headX = point.x;
                headY = point.y;
            }
            const hitPop = untilHit < 0 && object.kind === 'circle' ? 1 + Math.min(1, -untilHit / 200) * .35 : 1;
            const sliding = headX !== object.x || headY !== object.y;
            if (material) {
                if (sliding) this.materialBall(ctx, x(headX), y(headY), radius, color);
                else this.materialCircle(ctx, x(object.x), y(object.y), radius * hitPop, color);
                if (untilHit > 0) {
                    this.drawNumber(ctx, Mediaplayer._comboNumber(beatmap, index), x(object.x), y(object.y), radius, null, OsuMaterialSkin.toene(color).t10);
                    ctx.beginPath();
                    const ring = 1 + untilHit / approach * 2.4;
                    ctx.arc(x(object.x), y(object.y), radius * ring, 0, Math.PI * 2);
                    ctx.strokeStyle = OsuMaterialSkin.toene(color).t80;
                    ctx.lineWidth = Math.max(1, radius * 0.045 * ring);
                    ctx.stroke();
                }
                continue;
            }
            if (hitImage) {
                // Wie im Mediaplayer: Kopf bleibt am Start, der Sliderball (Follow-Circle) fährt die Bahn ab.
                image(hitImage, x(object.x), y(object.y), radius * 2 * hitPop);
                if (overlayImage && !config.hitCircleOverlayAboveNumber) image(overlayImage, x(object.x), y(object.y), radius * 2 * hitPop);
                if (sliding) {
                    if (followImage) image(followImage, x(headX), y(headY), radius * 2);
                    else this.defaultCircle(ctx, x(headX), y(headY), radius, color);
                }
            } else {
                this.defaultCircle(ctx, x(headX), y(headY), radius * hitPop, color);
            }

            if (untilHit > 0) {
                this.drawNumber(ctx, Mediaplayer._comboNumber(beatmap, index), x(object.x), y(object.y), radius, font);
                if (hitImage && overlayImage && config.hitCircleOverlayAboveNumber) image(overlayImage, x(object.x), y(object.y), radius * 2);
                const ring = 1 + untilHit / approach * 2.4;
                if (approachImage) {
                    image(approachImage, x(object.x), y(object.y), radius * 2 * ring);
                } else {
                    ctx.beginPath();
                    ctx.arc(x(object.x), y(object.y), radius * ring, 0, Math.PI * 2);
                    ctx.strokeStyle = color;
                    ctx.lineWidth = Math.max(1, radius * .1);
                    ctx.stroke();
                }
            }
        }
        ctx.globalAlpha = 1;
    },

    // Combo-Zahl mittig im Kreis: Skin-Bilder (wie im Mediaplayer, 0,8 × relativ zu 128 px), sonst Text.
    drawNumber(ctx, value, cx, cy, radius, font, materialColor) {
        const digits = String(value).split('').map(Number);
        if (font && digits.every(digit => font.digits[digit])) {
            const k = radius * 2 / 128 * 0.8;
            const glyphs = digits.map(digit => font.digits[digit]);
            const total = glyphs.reduce((sum, glyph) => sum + glyph.width * k, 0) - font.overlap * k * (glyphs.length - 1);
            let left = cx - total / 2;
            glyphs.forEach(glyph => {
                ctx.drawImage(glyph.image, left, cy - glyph.height * k / 2, glyph.width * k, glyph.height * k);
                left += (glyph.width - font.overlap) * k;
            });
            return;
        }
        if (materialColor) {
            ctx.fillStyle = materialColor;
            ctx.font = `500 ${Math.round(radius * .78)}px Google-sans, Arial, sans-serif`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(String(value), cx, cy + radius * .04);
            return;
        }
        ctx.fillStyle = '#fff';
        ctx.font = `700 ${Math.round(radius * .95)}px Google-sans, Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(value), cx, cy + radius * .05);
    },

    // Standard-Skin „Material You“: Ring (Ton 80) mit vier Lücken auf den Diagonalen, Fläche Ton 90.
    materialCircle(ctx, cx, cy, radius, color) {
        const toene = OsuMaterialSkin.toene(color);
        const r = radius * 0.94;
        const viertel = Math.PI / 2 * r;
        ctx.save();
        ctx.setLineDash([viertel * 0.92, viertel * 0.08]);
        ctx.lineDashOffset = viertel * 0.46; // Lücken mittig auf 45°, 135° …
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.strokeStyle = toene.t80;
        ctx.lineWidth = radius * 0.12;
        ctx.stroke();
        ctx.restore();
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 0.78, 0, Math.PI * 2);
        ctx.fillStyle = toene.t90;
        ctx.fill();
    },

    materialBall(ctx, cx, cy, radius, color) {
        const toene = OsuMaterialSkin.toene(color);
        const alpha = ctx.globalAlpha;
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 1.7, 0, Math.PI * 2);
        ctx.globalAlpha = alpha * 0.18;
        ctx.fillStyle = toene.t80;
        ctx.fill();
        ctx.globalAlpha = alpha;
        ctx.lineWidth = radius * 0.07;
        ctx.strokeStyle = toene.t80;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 0.62, 0, Math.PI * 2);
        ctx.fillStyle = toene.t90;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 0.24, 0, Math.PI * 2);
        ctx.fillStyle = toene.t30;
        ctx.fill();
    },

    materialSpinner(ctx, cx, cy, R, color, anteil) {
        const toene = OsuMaterialSkin.toene(color);
        ctx.save();
        ctx.translate(cx, cy);
        ctx.lineWidth = R * 0.055;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, R, 0, Math.PI * 2);
        ctx.strokeStyle = toene.t30;
        ctx.stroke();
        if (anteil > 0) {
            ctx.beginPath();
            for (let i = 0; i <= 160; i += 1) {
                const a = anteil * i / 160;
                const winkel = a * Math.PI * 2 - Math.PI / 2;
                const r = R + Math.sin(a * Math.PI * 2 * 14) * R * 0.035;
                if (i) ctx.lineTo(Math.cos(winkel) * r, Math.sin(winkel) * r);
                else ctx.moveTo(Math.cos(winkel) * r, Math.sin(winkel) * r);
            }
            ctx.strokeStyle = toene.t80;
            ctx.stroke();
        }
        ctx.rotate(anteil * Math.PI * 4);
        ctx.fillStyle = toene.t90;
        ctx.fill(new Path2D(OsuMaterialSkin.keks(R * 0.3)));
        ctx.restore();
    },

    // Standard-Skin: Combo-Farbe mit weißem Rand.
    defaultCircle(ctx, cx, cy, radius, color) {
        ctx.beginPath();
        ctx.arc(cx, cy, radius, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.lineWidth = Math.max(1.5, radius * .14);
        ctx.strokeStyle = '#fff';
        ctx.stroke();
    }
};

// ------------------------------------------------------------------ osu!-Standard-Skin „Material You“
// Gilt, wenn kein eigener osu!-Skin aktiv ist und Einstellungen → osu! → Standard-Skin auf „Material You“ steht.
// Wie bei Material 3 entstehen alle Farben aus einer Quellfarbe (der Combo-Farbe):
// Ton 90 = Kreisfläche, 80 = Ring/Rand/Anflugkreis, 30 = Slider-Bahn, „kern“ = Bahnmitte, 10 = Zahl.
// Gezeichnet wird an drei Stellen: DOM/CSS (index.css, data-standard-skin="material"), GPU (_gpuMaterialObjekt)
// und die Hover-Vorschau der Playlist (OsuPlaylistVorschau). Treffer-Chips und Cursor-Spur sind immer DOM.
const OsuMaterialSkin = {
    SPINNER_RADIUS: 150, // osu!-Pixel
    URTEILE: {
        300: { text: '300', grund: '#c4eed0', farbe: '#0f3d1f', icon: 'haken' },
        100: { text: '100', grund: '#d3e3ff', farbe: '#0f2f5c', icon: 'haken' },
        50: { text: '50', grund: '#ffdcbc', farbe: '#4a2800', icon: 'welle' },
        miss: { text: 'Verfehlt', grund: '#ffdad6', farbe: '#93000a', icon: 'kreuz' }
    },
    ICONS: {
        haken: 'M5 10.5l3.2 3.2L15 7',
        welle: 'M5 11c1.7-2.4 3.3-2.4 5 0s3.3 2.4 5 0',
        kreuz: 'M6.5 6.5l7 7M13.5 6.5l-7 7'
    },
    _toene: new Map(),
    _ticks: new WeakMap(),
    _enden: new WeakMap(),
    _spur: [],
    _context: null,

    aktiv() {
        return !Mediaplayer.activeSkin && window.Osu?.standardSkin?.() === 'material';
    },

    overlayMarkieren(overlay, material) {
        const wert = material ? 'material' : 'klassisch';
        if (overlay && overlay.dataset.standardSkin !== wert) overlay.dataset.standardSkin = wert;
    },

    // Combo-Farbe → Töne als CSS-Text (t90 …) und als [r, g, b, a] in 0–1 für die GPU (t90Gpu …)
    toene(farbe) {
        const key = farbe || '#dd69b9';
        let toene = this._toene.get(key);
        if (toene) return toene;
        const rgb = this._rgb(key);
        const mische = (ziel, anteil) => rgb.map(wert => Math.round(wert + (ziel - wert) * anteil));
        const stufen = { t90: mische(255, 0.72), t80: mische(255, 0.42), t30: mische(0, 0.62), kern: mische(0, 0.45), t10: mische(0, 0.78) };
        toene = {};
        Object.entries(stufen).forEach(([name, [r, g, b]]) => {
            toene[name] = `rgb(${r} ${g} ${b})`;
            toene[`${name}Gpu`] = [r / 255, g / 255, b / 255, 1];
        });
        if (this._toene.size > 64) this._toene.clear();
        this._toene.set(key, toene);
        return toene;
    },

    _rgb(text) {
        if (!this._context) this._context = document.createElement('canvas').getContext('2d');
        const context = this._context;
        context.fillStyle = '#000';
        context.fillStyle = text;
        const wert = context.fillStyle;
        if (wert.startsWith('#')) {
            const zahl = parseInt(wert.slice(1), 16);
            return [zahl >> 16 & 255, zahl >> 8 & 255, zahl & 255];
        }
        return (wert.match(/[\d.]+/g)?.map(Number) || [221, 105, 185]).slice(0, 3);
    },

    // ---------------------------------------------------------------- Treffer

    // Bewertung eines Klicks wie in osu! (Trefferfenster aus der OD)
    bewertung(beatmap, abstand) {
        const od = Number(beatmap?.overallDifficulty ?? 5);
        if (abstand <= 80 - 6 * od) return '300';
        if (abstand <= 140 - 8 * od) return '100';
        return '50';
    },

    // Treffer-Chip an einer Stelle im Spielfeld (osu!-Koordinaten); räumt sich nach der Animation selbst weg.
    urteil(overlay, x, y, art) {
        const info = this.URTEILE[art];
        if (!overlay || !info) return;
        const chip = document.createElement('span');
        chip.className = `Mediaplayer-urteil is-${art}`;
        chip.setAttribute('aria-hidden', 'true');
        chip.style.left = `${x / 512 * 100}%`;
        chip.style.top = `${y / 384 * 100}%`;
        chip.style.setProperty('--urteil-grund', info.grund);
        chip.style.setProperty('--urteil-farbe', info.farbe);
        chip.innerHTML = `<i><svg viewBox="0 0 20 20"><path d="${this.ICONS[info.icon]}"/></svg></i>${info.text}`;
        chip.addEventListener('animationend', () => chip.remove(), { once: true });
        overlay.append(chip);
        // Bei schnellen Streams nicht endlos stapeln
        const alle = overlay.querySelectorAll('.Mediaplayer-urteil');
        for (let i = 0; i < alle.length - 12; i += 1) alle[i].remove();
    },

    urteilAmSliderEnde(overlay, object) {
        const punkt = object.spanCount % 2 ? this.bahnEnden(object).ende : object.pathPoints[0];
        this.urteil(overlay, punkt.x, punkt.y, '300');
    },

    // ---------------------------------------------------------------- Slider

    // Wo steht der Sliderball? span (-1 = noch nicht gestartet) und anteil (Position 0–1 auf der Bahn)
    sliderStand(object, now) {
        if (now < object.time) return { span: -1, anteil: 0 };
        const dauer = Math.max(1, object.spanDuration);
        const span = Math.min(object.spanCount - 1, Math.floor((now - object.time) / dauer));
        let anteil = Math.min(1, (now - object.time - span * dauer) / dauer);
        if (span % 2) anteil = 1 - anteil;
        return { span, anteil };
    },

    // Umkehrpfeile, die noch kommen: am Ende vor jeder Hinfahrt mit Umkehr, am Anfang vor jeder Rückfahrt mit Umkehr.
    pfeile(object, stand) {
        const letzte = (object.spanCount || 1) - 2; // letzter Span, an dessen Ende umgekehrt wird
        const ab = Math.max(0, stand.span);
        if (letzte < ab) return { ende: false, anfang: false };
        return { ende: ab % 2 === 0 || ab + 1 <= letzte, anfang: ab % 2 === 1 || ab + 1 <= letzte };
    },

    // Tick-Positionen (Anteil 0–1 der Bahn); ältere Imports ohne tickInterval haben keine.
    ticks(object) {
        let liste = this._ticks.get(object);
        if (liste) return liste;
        liste = [];
        const abstand = object.tickInterval;
        const dauer = object.spanDuration;
        if (abstand > 0 && dauer > 0) {
            for (let zeit = abstand; zeit < dauer - 10 && liste.length < 64; zeit += abstand) liste.push(zeit / dauer);
        }
        this._ticks.set(object, liste);
        return liste;
    },

    // Ein Tick verschwindet, sobald der Ball in diesem Span an ihm vorbei ist (und kommt im nächsten Span wieder).
    tickSichtbar(anteil, stand) {
        if (stand.span < 0) return true;
        return stand.span % 2 ? anteil < stand.anteil : anteil > stand.anteil;
    },

    // Anfang und Ende der Bahn samt Richtung zurück in die Bahn (Grad), für die Umkehrpfeile.
    bahnEnden(object) {
        let enden = this._enden.get(object);
        if (enden) return enden;
        const laenge = object.pathLength || 1;
        const auf = abstand => Osu.pointOnPath(object.pathPoints, Math.max(0, Math.min(laenge, abstand)), laenge);
        const anfang = auf(0);
        const ende = auf(laenge);
        const nachAnfang = auf(Math.min(laenge, 8));
        const vorEnde = auf(Math.max(0, laenge - 8));
        enden = {
            anfang,
            ende,
            anfangWinkel: Math.atan2(nachAnfang.y - anfang.y, nachAnfang.x - anfang.x) * 180 / Math.PI,
            endeWinkel: Math.atan2(vorEnde.y - ende.y, vorEnde.x - ende.x) * 180 / Math.PI
        };
        this._enden.set(object, enden);
        return enden;
    },

    // DOM-Weg: Bahnmitte, Ticks und Umkehrpfeile in die SVG-Gruppe des Sliders
    sliderSchmuck(group, object, diameter, pathData) {
        const ns = 'http://www.w3.org/2000/svg';
        const kern = document.createElementNS(ns, 'path');
        kern.setAttribute('d', pathData);
        kern.setAttribute('stroke-width', String(diameter * 0.45));
        kern.classList.add('Mediaplayer-slider-core');
        group.append(kern);
        group._ticks = this.ticks(object).map(anteil => {
            const punkt = Osu.pointOnPath(object.pathPoints, object.pathLength * anteil, object.pathLength);
            const tick = document.createElementNS(ns, 'circle');
            tick.setAttribute('cx', String(punkt.x));
            tick.setAttribute('cy', String(punkt.y));
            tick.setAttribute('r', String(diameter * 0.07));
            tick.classList.add('Mediaplayer-slider-tick');
            group.append(tick);
            return { tick, anteil, sichtbar: true };
        });
        if ((object.spanCount || 1) > 1) {
            const enden = this.bahnEnden(object);
            const q = diameter * 0.31;
            const s = diameter * 0.1615;
            const pfeil = (punkt, winkel) => {
                const g = document.createElementNS(ns, 'g');
                g.classList.add('Mediaplayer-slider-pfeil');
                g.setAttribute('transform', `translate(${punkt.x} ${punkt.y}) rotate(${winkel})`);
                g.innerHTML = `<rect x="${-q}" y="${-q}" width="${q * 2}" height="${q * 2}" rx="${q * 0.55}"/><path d="M${-s * 0.7} 0H${s * 0.55}M${s * 0.05} ${-s * 0.55}L${s * 0.7} 0L${s * 0.05} ${s * 0.55}" stroke-width="${diameter * 0.071}"/>`;
                group.append(g);
                return g;
            };
            group._pfeile = { ende: pfeil(enden.ende, enden.endeWinkel), anfang: pfeil(enden.anfang, enden.anfangWinkel) };
        }
    },

    sliderSchmuckStand(group, object, now) {
        if (!group) return;
        const stand = this.sliderStand(object, now);
        group._ticks?.forEach(eintrag => {
            const sichtbar = this.tickSichtbar(eintrag.anteil, stand);
            if (sichtbar === eintrag.sichtbar) return;
            eintrag.sichtbar = sichtbar;
            eintrag.tick.style.visibility = sichtbar ? '' : 'hidden';
        });
        if (group._pfeile) {
            const pfeile = this.pfeile(object, stand);
            // Am Anfang liegt bis zum Treffer der Kreis drauf: den Pfeil erst danach zeigen
            const zeigen = { ende: pfeile.ende, anfang: pfeile.anfang && stand.span >= 0 };
            ['ende', 'anfang'].forEach(seite => {
                const wert = zeigen[seite] ? '' : 'hidden';
                if (group._pfeile[seite].style.visibility !== wert) group._pfeile[seite].style.visibility = wert;
            });
        }
    },

    // ---------------------------------------------------------------- Spinner

    // Welliger Kreis (Material 3 Expressive), Start oben, im Uhrzeigersinn
    welle(radius, ausschlag, wellen = 14, punkte = 224) {
        let d = '';
        for (let i = 0; i <= punkte; i += 1) {
            const anteil = i / punkte;
            const winkel = anteil * Math.PI * 2 - Math.PI / 2;
            const r = radius + Math.sin(anteil * Math.PI * 2 * wellen) * ausschlag;
            d += `${i ? 'L' : 'M'}${(Math.cos(winkel) * r).toFixed(2)} ${(Math.sin(winkel) * r).toFixed(2)}`;
        }
        return d;
    },

    // Keks-Form (Material-Shape „Cookie 9“) um den Mittelpunkt
    keks(radius, zacken = 9) {
        let d = '';
        for (let i = 0; i <= 144; i += 1) {
            const winkel = i / 144 * Math.PI * 2;
            const r = radius * (1 + 0.09 * Math.cos(winkel * zacken));
            d += `${i ? 'L' : 'M'}${(Math.cos(winkel) * r).toFixed(2)} ${(Math.sin(winkel) * r).toFixed(2)}`;
        }
        return `${d}Z`;
    },

    spinnerElement(farbe) {
        const R = this.SPINNER_RADIUS;
        const t = this.toene(farbe);
        const element = document.createElement('div');
        element.className = 'Mediaplayer-spinner';
        element.setAttribute('aria-hidden', 'true');
        const rand = R * 1.1;
        element.innerHTML = `<svg viewBox="${-rand} ${-rand} ${rand * 2} ${rand * 2}">`
            + `<circle r="${R}" fill="none" stroke="${t.t30}" stroke-width="${R * 0.055}" opacity=".9"/>`
            + `<path class="is-fortschritt" d="${this.welle(R, R * 0.035)}" pathLength="1" fill="none" stroke="${t.t80}" stroke-width="${R * 0.055}" stroke-linecap="round" stroke-dasharray="0 1"/>`
            + `<path class="is-keks" d="${this.keks(R * 0.3)}" fill="${t.t90}"/>`
            + `<text y="${-R * 0.03}" fill="${t.t10}" font-size="${R * 0.12}" font-weight="500" text-anchor="middle" dominant-baseline="central">0 %</text>`
            + `<text y="${R * 0.13}" fill="${t.t10}" font-size="${R * 0.065}" font-weight="500" text-anchor="middle" dominant-baseline="central" opacity=".75">drehen</text></svg>`;
        element._fortschritt = element.querySelector('.is-fortschritt');
        element._keks = element.querySelector('.is-keks');
        element._prozent = element.querySelector('text');
        return element;
    },

    spinnerStand(element, anteil) {
        const prozent = Math.round(anteil * 100);
        if (element._stand === prozent) return;
        element._stand = prozent;
        element._fortschritt.setAttribute('stroke-dasharray', `${anteil} 1`);
        element._fortschritt.style.visibility = anteil > 0 ? '' : 'hidden';
        element._keks.setAttribute('transform', `rotate(${anteil * 720})`);
        element._prozent.textContent = `${prozent} %`;
    },

    // ---------------------------------------------------------------- GPU-Bilder

    // Weiße Bilder für den Atlas (werden beim Zeichnen eingefärbt): Pfeil-Plättchen, Pfeil in 24 Drehungen, Keks.
    atlasBilder() {
        const bild = (groesse, malen) => {
            const canvas = document.createElement('canvas');
            canvas.width = groesse;
            canvas.height = groesse;
            const context = canvas.getContext('2d');
            context.fillStyle = '#fff';
            context.strokeStyle = '#fff';
            malen(context, groesse);
            return canvas;
        };
        const items = [];
        const quadrat = bild(96, (context, g) => {
            context.beginPath();
            context.roundRect(2, 2, g - 4, g - 4, (g - 4) / 2 * 0.55);
            context.fill();
        });
        items.push({ key: 'md-quadrat', source: quadrat, width: 96, height: 96 });
        for (let stufe = 0; stufe < 24; stufe += 1) {
            const pfeil = bild(96, (context, g) => {
                const s = g * 0.26;
                context.translate(g / 2, g / 2);
                context.rotate(stufe * 15 * Math.PI / 180);
                context.lineWidth = g * 0.115;
                context.lineCap = 'round';
                context.lineJoin = 'round';
                context.beginPath();
                context.moveTo(-s * 0.7, 0);
                context.lineTo(s * 0.55, 0);
                context.moveTo(s * 0.05, -s * 0.55);
                context.lineTo(s * 0.7, 0);
                context.lineTo(s * 0.05, s * 0.55);
                context.stroke();
            });
            items.push({ key: `md-pfeil-${stufe}`, source: pfeil, width: 96, height: 96 });
        }
        const keks = bild(128, (context, g) => {
            context.translate(g / 2, g / 2);
            context.fill(new Path2D(this.keks(g / 2 / 1.09 - 1)));
        });
        items.push({ key: 'md-keks', source: keks, width: 128, height: 128 });
        return items;
    },

    // ---------------------------------------------------------------- Cursor-Spur

    // Position in Prozent des Spielfelds (wie der Cursor selbst)
    spurPunkt(x, y) {
        const jetzt = performance.now();
        this._spur.push({ x, y, zeit: jetzt });
        if (this._spur.length > 48) this._spur.splice(0, this._spur.length - 48);
    },

    spurZeichnen(overlay, material) {
        let svg = overlay?.querySelector(':scope > .Mediaplayer-spur');
        if (!material) {
            svg?.remove();
            return;
        }
        if (!overlay) return;
        if (!svg) {
            svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.classList.add('Mediaplayer-spur');
            svg.setAttribute('viewBox', '0 0 100 100');
            svg.setAttribute('preserveAspectRatio', 'none');
            svg.setAttribute('aria-hidden', 'true');
            svg.innerHTML = '<path vector-effect="non-scaling-stroke"/>';
            overlay.append(svg);
        }
        const grenze = performance.now() - 140;
        while (this._spur.length && this._spur[0].zeit < grenze) this._spur.shift();
        const d = this._spur.length > 1 ? this._spur.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join('') : '';
        const pfad = svg.firstChild;
        if (pfad.getAttribute('d') !== d) pfad.setAttribute('d', d);
    }
};

window.Mediaplayer = Mediaplayer;
Mediaplayer.init();
OsuPlaylistVorschau.init();
