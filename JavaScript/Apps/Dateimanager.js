/** Lokaler Dateimanager, getrennt nach aktivem AstrieOS-Konto. */
const Dateinmanager = {
    DB_NAME: 'astrieos_dateien',
    DB_VERSION: 1,
    STORE: 'eintraege',
    database: null,
    root: null,
    folderId: null,
    inTrash: false,
    search: '',
    sort: 'name',
    entries: [],
    categories: [
        ['Dokumente', 'description_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'],
        ['Downloads', 'download_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'],
        ['Videos', 'video_library_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'],
        ['Audio', 'music_note_2_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'],
        ['Bilder', 'photo_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg']
    ],
    fileIcons: {
        text: '/Res/Bild/Icon/Window/file_text.svg',
        code: '/Res/Bild/Icon/Window/file_code.svg',
        audio: '/Res/Bild/Icon/Window/file_audio.svg',
        video: '/Res/Bild/Icon/Window/file_video.svg',
        image: '/Res/Bild/Icon/Window/file_image.svg',
        pdf: '/Res/Bild/Icon/Window/file_pdf.svg',
        osu: '/Res/Bild/Icon/Window/file_osu.svg',
        model: '/Res/Bild/Icon/Window/file_model.svg',
        generic: '/Res/Bild/Icon/Window/file_generic.svg',
        player: '/Res/Bild/Icon/Topbar/music_note_2_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg'
    },

    async mount(root) {
        this.root = root;
        this.folderId = null;
        this.inTrash = false;
        this.search = '';
        const search = root.querySelector('.D-suche');
        const sort = root.querySelector('.Datein-sort');
        if (search) search.value = '';
        if (sort) sort.value = 'name';
        root.querySelector('[data-action="home"]')?.addEventListener('click', () => this.goHome());
        root.querySelector('[data-action="upload"]')?.addEventListener('click', () => root.querySelector('.Datein-file-input')?.click());
        root.querySelector('[data-action="create"]')?.addEventListener('click', () => this.createFolder());
        root.querySelector('[data-action="trash"]')?.addEventListener('click', () => this.openTrash());
        search?.addEventListener('input', () => { this.search = search.value.trim().toLocaleLowerCase('de'); this.render(); });
        sort?.addEventListener('change', () => { this.sort = sort.value; this.render(); });
        root.querySelector('.Datein-file-input')?.addEventListener('change', event => this.uploadFiles([...event.target.files]));
        window.addEventListener('astrie-account-changed', () => this.refresh(), { signal: this._lifecycleSignal(root) });
        try {
            await this.openDatabase();
            await this.ensureDefaultFolders();
            await this.refresh();
        } catch (error) {
            console.error('[Dateinmanager] Initialisierung fehlgeschlagen:', error);
            this.setStatus(`Der lokale Dateispeicher konnte nicht geöffnet werden. ${error.message || ''}`, true);
        }
    },

    _lifecycleSignal(root) {
        // Keep account-change listeners scoped to the window instance.
        const controller = new AbortController();
        const observer = new MutationObserver(() => {
            if (!root.isConnected) { controller.abort(); observer.disconnect(); }
        });
        observer.observe(document.body, { childList: true, subtree: true });
        return controller.signal;
    },

    async openDatabase() {
        if (this.database) return this.database;
        this.database = await new Promise((resolve, reject) => {
            const request = indexedDB.open(this.DB_NAME, this.DB_VERSION);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains(this.STORE)) {
                    const store = db.createObjectStore(this.STORE, { keyPath: 'id' });
                    store.createIndex('accountId', 'accountId', { unique: false });
                }
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error || new Error('IndexedDB ist nicht verfügbar.'));
            request.onblocked = () => reject(new Error('Ein anderer Tab blockiert den Dateispeicher.'));
        });
        this.database.onversionchange = () => { this.database.close(); this.database = null; };
        return this.database;
    },

    closeDatabase() {
        this.database?.close();
        this.database = null;
    },

    accountId() { return window.Nutzerspeicher?.getAktiveKontoId?.() || 'gast'; },
    accountName() { return window.Nutzerspeicher?.getAktivesKonto?.()?.username || 'Gast!'; },
    id() { return `datei_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`; },

    async allEntries() {
        const db = await this.openDatabase();
        return new Promise((resolve, reject) => {
            const request = db.transaction(this.STORE, 'readonly').objectStore(this.STORE).getAll();
            request.onsuccess = () => resolve(request.result || []);
            request.onerror = () => reject(request.error || new Error('Dateiliste konnte nicht geladen werden.'));
        });
    },

    async write(entry) {
        const db = await this.openDatabase();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(this.STORE, 'readwrite');
            tx.objectStore(this.STORE).put(entry);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error || new Error('Änderung konnte nicht gespeichert werden.'));
            tx.onabort = () => reject(tx.error || new Error('Speichern wurde abgebrochen.'));
        });
    },

    async remove(id) {
        const db = await this.openDatabase();
        return new Promise((resolve, reject) => {
            const tx = db.transaction(this.STORE, 'readwrite');
            tx.objectStore(this.STORE).delete(id);
            tx.oncomplete = () => resolve(true);
            tx.onerror = () => reject(tx.error || new Error('Eintrag konnte nicht gelöscht werden.'));
        });
    },

    async ensureDefaultFolders() {
        const accountId = this.accountId();
        const entries = await this.allEntries();
        const existing = entries.filter(item => item.accountId === accountId && item.parentId === null);
        if (existing.length) return;
        for (const [name] of this.categories) {
            await this.write({ id: this.id(), accountId, parentId: null, name, kind: 'folder', size: 0, modifiedAt: Date.now(), trashedAt: null });
        }
    },

    async refresh() {
        if (!this.root?.isConnected) return;
        try {
            await this.ensureDefaultFolders();
            this.entries = (await this.allEntries()).filter(item => item.accountId === this.accountId());
            const account = this.root.querySelector('.Datein-name');
            if (account) account.textContent = this.accountName();
            if (this.folderId && !this.entries.some(item => item.id === this.folderId && !item.trashedAt)) this.folderId = null;
            this.render();
        } catch (error) {
            console.error('[Dateinmanager] Laden fehlgeschlagen:', error);
            this.setStatus(`Dateien konnten nicht geladen werden. ${error.message || ''}`, true);
        }
    },

    goHome() { this.folderId = null; this.inTrash = false; this.render(); },
    openTrash() { this.folderId = null; this.inTrash = true; this.render(); },

    async createFolder() {
        const name = await this.ask('Name des neuen Ordners:', 'Neuer Ordner');
        if (!name) return;
        const clean = this.cleanName(name);
        if (!clean || this.nameExists(clean)) return this.setStatus('In diesem Ordner gibt es bereits einen Eintrag mit diesem Namen.', true);
        await this.write({ id: this.id(), accountId: this.accountId(), parentId: this.folderId, name: clean, kind: 'folder', size: 0, modifiedAt: Date.now(), trashedAt: null });
        await this.refresh();
        this.setStatus(`Ordner „${clean}“ wurde erstellt.`);
    },

    async uploadFiles(files) {
        if (!files.length) return;
        try {
            for (const file of files) {
                const name = this.cleanName(file.name);
                if (this.nameExists(name)) { this.setStatus(`„${name}“ existiert in diesem Ordner bereits.`, true); continue; }
                await this.write({ id: this.id(), accountId: this.accountId(), parentId: this.folderId, name, kind: 'file', mime: file.type || 'application/octet-stream', size: file.size, blob: file, modifiedAt: Date.now(), trashedAt: null });
            }
            this.root.querySelector('.Datein-file-input').value = '';
            await this.refresh();
            this.setStatus(`${files.length === 1 ? 'Datei' : 'Dateien'} hochgeladen.`);
        } catch (error) {
            console.error('[Dateinmanager] Upload fehlgeschlagen:', error);
            this.setStatus(`Upload fehlgeschlagen. ${error.message || ''}`, true);
        }
    },

    async togglePrivat(entry) {
        entry.privat = !entry.privat;
        if (!entry.privat) delete entry.privat;
        await this.write(entry);
        await this.refresh();
        this.setStatus(entry.privat ? `„${entry.name}“ ist privat und kommt in keinen Export.` : `„${entry.name}“ ist nicht mehr privat.`);
    },

    async rename(entry) {
        const name = await this.ask('Neuer Name:', entry.name);
        if (!name) return;
        const clean = this.cleanName(name);
        if (this.nameExists(clean, entry.id)) return this.setStatus('In diesem Ordner gibt es bereits einen Eintrag mit diesem Namen.', true);
        entry.name = clean;
        entry.modifiedAt = Date.now();
        await this.write(entry);
        await this.refresh();
    },

    async trashEntry(entry) {
        if (!await this.confirm(`„${entry.name}“ in den Papierkorb verschieben?`)) return;
        const now = Date.now();
        entry.trashedAt = now;
        entry.modifiedAt = now;
        await this.write(entry);
        await this.setTrashForDescendants(entry.id, now);
        await this.refresh();
        if (window.Expressive?.aktiv) window.Benachrichtigungen?.zeigen({ id: 'datein-papierkorb', titel: 'Im Papierkorb', text: entry.name, quelle: 'Datein', typ: 'erfolg', verlauf: false, ton: false, dauer: 7000,
            aktionen: [{ text: 'Rückgängig', primaer: true, run: () => this.restore(entry) }] });
    },

    async setTrashForDescendants(parentId, trashedAt) {
        for (const child of this.entries.filter(item => item.parentId === parentId && !item.trashedAt)) {
            child.trashedAt = trashedAt;
            child.modifiedAt = trashedAt;
            await this.write(child);
            await this.setTrashForDescendants(child.id, trashedAt);
        }
    },

    async restore(entry) {
        entry.trashedAt = null;
        entry.parentId = this.entries.some(item => item.id === entry.parentId && !item.trashedAt) ? entry.parentId : null;
        entry.modifiedAt = Date.now();
        await this.write(entry);
        await this.restoreDescendants(entry.id);
        await this.refresh();
    },

    async restoreDescendants(parentId) {
        for (const child of this.entries.filter(item => item.parentId === parentId && item.trashedAt)) {
            child.trashedAt = null;
            child.modifiedAt = Date.now();
            await this.write(child);
            await this.restoreDescendants(child.id);
        }
    },

    async deletePermanently(entry) {
        if (!await this.confirm(`„${entry.name}“ endgültig löschen?`)) return;
        const descendants = this.entries.filter(item => item.parentId === entry.id);
        for (const child of descendants) await this.deletePermanentlySilent(child);
        await this.remove(entry.id);
        await this.refresh();
    },

    async deletePermanentlySilent(entry) {
        for (const child of this.entries.filter(item => item.parentId === entry.id)) await this.deletePermanentlySilent(child);
        await this.remove(entry.id);
    },

    download(entry) {
        if (!entry.blob) return this.setStatus('Der Dateiinhalt ist nicht verfügbar.', true);
        const url = URL.createObjectURL(entry.blob);
        const link = document.createElement('a');
        link.href = url; link.download = entry.name; link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    },

    fileType(entry) {
        const extension = entry.name.split('.').pop()?.toLocaleLowerCase('en') || '';
        const mime = entry.mime || '';
        if (extension === 'osz' || extension === 'osu') return 'osu';
        if (mime.startsWith('audio/') || /^(mp3|ogg|oga|ogx|wav|m4a|m4b|aac|flac|opus|weba)$/.test(extension)) return 'audio';
        if (mime.startsWith('video/') || /^(mp4|webm|mov|m4v|ogv|avi|mkv)$/.test(extension)) return 'video';
        if (mime.startsWith('image/') || /^(png|jpe?g|gif|webp|avif|svg|bmp|ico)$/.test(extension)) return 'image';
        if (extension === 'pdf' || mime === 'application/pdf') return 'pdf';
        if (/^(glb|gltf|obj|stl)$/.test(extension) || mime.startsWith('model/')) return 'model';
        if (/^(txt|md|markdown|csv|log|ini|xml|ya?ml)$/.test(extension)) return 'text';
        if (/^(js|mjs|cjs|ts|tsx|jsx|html?|css|json|py|java|c|cc|cpp|h|hpp|sh|sql|php|rs|go|vue|svelte)$/.test(extension)) return 'code';
        return 'generic';
    },

    async openFile(entry) {
        if (/\.astrie$/i.test(entry.name) && window.Sicherung) {
            return window.Sicherung.importieren(new File([entry.blob], entry.name, { type: entry.mime || 'application/zip' }));
        }
        const type = this.fileType(entry);
        window.Menue?.zuletztMerken?.(entry, type);
        if (type === 'audio' || type === 'video' || type === 'osu') {
            const label = { audio: 'Audiofenster', video: 'Videofenster', osu: 'osu!-Fenster' }[type];
            const app = await window.Popup?.choose?.(
                `„${entry.name}“ kann im Mediaplayer oder in einem eigenen ${label} geöffnet werden.`,
                [
                    { value: 'player', label: 'Im Mediaplayer öffnen', description: 'Zur Mediathek hinzufügen und direkt abspielen', icon: this.fileIcons.player },
                    { value: 'preview', label: `Im eigenen ${label} öffnen`, description: type === 'osu' ? 'Mit Hintergrundbild, Hitsounds und Kiai-Time abspielen' : 'Direkt mit der eingebauten Wiedergabesteuerung öffnen', icon: this.fileIcons[type] }
                ],
                { title: 'Datei öffnen', cancelLabel: 'Abbrechen' }
            );
            if (!app) return;
            if (app === 'player') return this.openInMediaplayer(entry);
            return this.openPreview(entry, type);
        }
        return this.openPreview(entry, type);
    },

    /** Für „Zuletzt geöffnet“ im Menü: Datei des aktiven Kontos per ID öffnen. false = gibt es nicht mehr. */
    async oeffneNachId(id) {
        const alle = (await this.allEntries()).filter(item => item.accountId === this.accountId());
        const entry = alle.find(item => item.id === id && item.kind === 'file' && !item.trashedAt && item.blob);
        if (!entry) return false;
        // Ohne offenes Datein-Fenster kennt siblingFiles den Ordner noch nicht (.gltf-Texturen, .osu-Audio …)
        if (!this.root?.isConnected) this.entries = alle;
        await this.openFile(entry);
        return true;
    },

    async openInMediaplayer(entry) {
        if (typeof window.openMusikplayerPanel !== 'function' || !window.AstrieRuntime) {
            return window.Popup?.alert?.('Der Mediaplayer ist gerade nicht verfügbar.', { title: 'Datei öffnen', type: 'error' });
        }
        try {
            await window.AstrieRuntime.loadScript('/JavaScript/Medien/Mediaplayer.js');
            const playerPanel = await window.openMusikplayerPanel();
            const player = window.Mediaplayer;
            if (!playerPanel || !player) {
                return window.Popup?.alert?.('Der Mediaplayer konnte nicht geöffnet werden.', { title: 'Datei öffnen', type: 'error' });
            }
            await player.libraryReady;
            const file = new File([entry.blob], entry.name, { type: entry.mime || entry.blob.type || 'application/octet-stream' });
            const isBeatmap = this.fileType(entry) === 'osu';
            let index = isBeatmap ? -1 : player.tracks.findIndex(track => track.blob?.name === file.name && track.blob.size === file.size && track.blob.lastModified === file.lastModified);
            if (index < 0) {
                const previousCount = player.tracks.length;
                // Eine einzelne .osu braucht Audio, Hintergrund und Hitsounds aus demselben Ordner.
                const extra = isBeatmap && /\.osu$/i.test(entry.name)
                    ? this.siblingFiles(entry).map(item => new File([item.blob], item.name, { type: item.blob.type || '' }))
                    : [];
                await player.importFiles([file, ...extra]);
                index = isBeatmap
                    ? (player.tracks.length > previousCount ? previousCount : -1)
                    : player.tracks.findIndex((track, trackIndex) => trackIndex >= previousCount && track.blob?.name === file.name);
            }
            if (index < 0) {
                return window.Popup?.alert?.(`„${entry.name}“ konnte nicht in den Mediaplayer übernommen werden.`, { title: 'Format nicht unterstützt', type: 'warning' });
            }
            player.select(index, true);
        } catch (error) {
            console.error('[Dateinmanager] Mediaplayer-Übergabe fehlgeschlagen:', error);
            await window.Popup?.alert?.(`„${entry.name}“ konnte nicht geöffnet werden. ${error.message || ''}`, { title: 'Datei öffnen', type: 'error' });
        }
    },

    async openPreview(entry, type = this.fileType(entry)) {
        const windowId = `datei-vorschau-${entry.id}`;
        const existing = window.WindowManager?.windows?.[windowId];
        if (existing) {
            existing.minimized ? window.WindowManager.restoreWindow(windowId) : window.WindowManager.focusWindow(windowId);
            return;
        }
        if (!window.WindowManager?.template) return window.Popup?.alert?.('Das Fenstersystem ist noch nicht bereit.', { title: 'Datei öffnen', type: 'error' });
        this.loadPreviewStyles();
        const content = document.createElement('div');
        content.className = `File-preview File-preview-${type}`;
        const viewer = document.createElement('div');
        viewer.className = 'File-preview-viewer';
        viewer.textContent = 'Datei wird geöffnet …';
        content.append(viewer);
        const audioLike = type === 'audio' || type === 'osu';
        const win = window.WindowManager.createWindow({
            id: windowId,
            title: entry.name,
            icon: this.fileIcons[type] || this.fileIcons.generic,
            content,
            width: audioLike ? 580 : 900,
            height: audioLike ? (type === 'osu' ? 330 : 300) : 620
        });
        if (!win) return;
        const download = document.createElement('button');
        download.className = 'File-preview-download';
        download.type = 'button';
        download.textContent = 'Datei herunterladen';
        download.addEventListener('click', () => this.download(entry));
        content.append(download);

        if (type === 'text' || type === 'code') {
            try {
                const pre = document.createElement('pre');
                pre.className = 'File-preview-text';
                pre.textContent = await entry.blob.text();
                viewer.replaceChildren(pre);
            } catch (error) {
                viewer.textContent = `Datei konnte nicht gelesen werden. ${error.message || ''}`;
            }
            return;
        }

        if (type === 'audio' || type === 'video' || type === 'osu') {
            content.classList.toggle('File-preview-audio', type === 'osu');
            try {
                if (!window.FensterPlayer) await window.AstrieRuntime.loadScript('/JavaScript/Medien/Fenster_player.js');
                const osu = type === 'osu' ? await window.FensterPlayer.loadOsu(entry, this.siblingFiles(entry)) : null;
                if (!window.WindowManager?.windows?.[windowId]) return; // währenddessen geschlossen
                window.FensterPlayer.create({
                    entry, type, viewer, windowId, osu,
                    onClose: callback => this.onWindowClosed(windowId, callback),
                    onDownload: () => this.download(entry)
                });
            } catch (error) {
                console.error('[Dateinmanager] Fenster-Player konnte nicht geladen werden:', error);
                viewer.textContent = type === 'osu'
                    ? `Die Beatmap konnte nicht geöffnet werden. ${error.message || ''}`
                    : 'Der Player konnte nicht geladen werden. Du kannst die Datei herunterladen.';
            }
            return;
        }

        if (type === 'model') {
            try {
                if (!window.ModellViewer) await window.AstrieRuntime.loadScript('/JavaScript/Medien/Modell_viewer.js');
                if (!window.WindowManager?.windows?.[windowId]) return; // währenddessen geschlossen
                await window.ModellViewer.create({
                    entry, viewer, windowId,
                    geschwister: this.siblingFiles(entry),
                    onClose: callback => this.onWindowClosed(windowId, callback),
                    onDownload: () => this.download(entry)
                });
            } catch (error) {
                console.error('[Dateinmanager] 3D-Viewer konnte nicht geladen werden:', error);
                viewer.textContent = 'Der 3D-Viewer konnte nicht geladen werden. Du kannst die Datei herunterladen.';
            }
            return;
        }

        if (type === 'image') {
            const image = document.createElement('img');
            image.className = 'File-preview-image';
            image.alt = entry.name;
            image.src = URL.createObjectURL(entry.blob);
            this.revokePreviewUrlOnClose(windowId, image.src);
            viewer.replaceChildren(image);
            return;
        }

        if (type === 'pdf') {
            const frame = document.createElement('iframe');
            frame.className = 'File-preview-pdf';
            frame.title = entry.name;
            frame.src = URL.createObjectURL(entry.blob);
            this.revokePreviewUrlOnClose(windowId, frame.src);
            viewer.replaceChildren(frame);
            return;
        }

        viewer.textContent = `Für „${entry.name}“ ist keine Vorschau verfügbar. Du kannst die Datei herunterladen.`;
    },

    // Andere Dateien im selben Ordner (für einzelne .osu: Audio, Hintergrund, Hitsounds).
    siblingFiles(entry) {
        return this.entries
            .filter(item => item.kind === 'file' && item.parentId === entry.parentId && !item.trashedAt && item.id !== entry.id && item.blob)
            .map(item => ({ name: item.name, blob: item.blob }));
    },

    loadPreviewStyles() {
        if (document.querySelector('link[data-file-preview-styles]')) return;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = '/ui/Ui_css/Datei-vorschau.css';
        link.dataset.filePreviewStyles = 'true';
        document.head.append(link);
    },

    revokePreviewUrlOnClose(windowId, url) {
        this.onWindowClosed(windowId, () => URL.revokeObjectURL(url));
    },

    onWindowClosed(windowId, callback) {
        const cleanup = event => {
            if (event.detail?.id !== windowId) return;
            callback();
            window.removeEventListener('astrie-window-closed', cleanup);
        };
        window.addEventListener('astrie-window-closed', cleanup);
    },

    fileIcon(entry) {
        const type = this.fileType(entry);
        return this.fileIcons[type] || this.fileIcons.generic;
    },

    nameExists(name, exceptId = null) {
        return this.entries.some(item => item.id !== exceptId && item.parentId === this.folderId && !item.trashedAt && item.name.toLocaleLowerCase('de') === name.toLocaleLowerCase('de'));
    },
    cleanName(name) { return String(name).trim().replace(/[\/\\]/g, '').replace(/\0/g, '').slice(0, 180); },
    async ask(message, value = '') { return window.Popup?.prompt ? window.Popup.prompt(message, { title: 'Dateimanager', value, confirmLabel: 'Speichern' }) : window.prompt(message, value); },
    async confirm(message) { return window.Popup?.confirm ? window.Popup.confirm(message, { title: 'Dateimanager', confirmLabel: 'Bestätigen' }) : window.confirm(message); },
    setStatus(message, error = false) {
        const status = this.root?.querySelector('.Datein-status');
        if (status) { status.textContent = message; status.classList.toggle('is-error', error); }
    },
    formatSize(size) {
        if (!size) return '0 B';
        const units = ['B', 'KB', 'MB', 'GB'];
        const index = Math.min(Math.floor(Math.log(size) / Math.log(1024)), units.length - 1);
        // Ein Format für alle Zeilen: toLocaleString baut sonst für jede Zeile ein neues (500 Dateien: 31 ms am Handy)
        const sprache = window.Sprache?.locale || 'de-DE';
        if (this._zahlSprache !== sprache) { this._zahlSprache = sprache; this._zahl = new Intl.NumberFormat(sprache, { maximumFractionDigits: 1 }); }
        return `${this._zahl.format(size / 1024 ** index)} ${units[index]}`;
    },

    /** Zurück-Taste (Touch): erst einen Ordner hoch oder aus dem Papierkorb, erst dann geht die App zu. */
    zurueck(win) {
        if (!this.root || (win && !win.content?.contains(this.root))) return false;
        if (this.inTrash) { this.goHome(); return true; }
        if (!this.folderId) return false;
        const ordner = this.entries.find(item => item.id === this.folderId);
        this.folderId = this.entries.some(item => item.id === ordner?.parentId) ? ordner.parentId : null;
        this.render();
        return true;
    },

    render() {
        if (!this.root?.isConnected) return;
        const list = this.root.querySelector('.Datein-list');
        const crumbs = this.root.querySelector('.Datein-breadcrumbs');
        const count = this.root.querySelector('.Datein-count');
        if (!list || !crumbs) return;
        crumbs.replaceChildren();
        const chain = [];
        let current = this.entries.find(item => item.id === this.folderId);
        while (current) { chain.unshift(current); current = this.entries.find(item => item.id === current.parentId); }
        if (!this.inTrash) {
            const home = document.createElement('button');
            home.type = 'button'; home.className = 'Datein-crumb'; home.textContent = 'Dateien';
            home.addEventListener('click', () => this.goHome()); crumbs.append(home);
            chain.forEach((entry, index) => {
                const sep = document.createElement('span'); sep.className = 'Datein-separator'; sep.textContent = '›'; crumbs.append(sep);
                const button = document.createElement('button'); button.type = 'button'; button.className = 'Datein-crumb'; button.textContent = entry.name;
                button.addEventListener('click', () => { this.folderId = entry.id; this.render(); });
                if (index === chain.length - 1) button.disabled = true;
                crumbs.append(button);
            });
        } else {
            const label = document.createElement('span'); label.className = 'Datein-crumb'; label.textContent = 'Papierkorb'; crumbs.append(label);
        }
        const folder = this.entries.find(item => item.id === this.folderId);
        const visible = this.entries.filter(item => this.inTrash ? Boolean(item.trashedAt) : !item.trashedAt && item.parentId === this.folderId)
            .filter(item => !this.search || item.name.toLocaleLowerCase('de').includes(this.search));
        visible.sort((a, b) => {
            if (this.sort === 'modified') return b.modifiedAt - a.modifiedAt;
            if (this.sort === 'size') return b.size - a.size || a.name.localeCompare(b.name, 'de');
            if (this.sort === 'type') return a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, 'de');
            return (a.kind === b.kind ? 0 : a.kind === 'folder' ? -1 : 1) || a.name.localeCompare(b.name, 'de');
        });
        list.replaceChildren();
        if (!this.inTrash && this.folderId) {
            const back = this.entries.find(item => item.id === folder?.parentId);
            const up = document.createElement('button'); up.type = 'button'; up.className = 'Datein-row Datein-up'; up.innerHTML = '<span class="Datein-item-icon">↰</span><span class="Datein-item-name">Übergeordneter Ordner</span>';
            up.addEventListener('click', () => { this.folderId = back?.id || null; this.render(); }); list.append(up);
        }
        // Lange Ordner in Stücken: die ersten Zeilen sofort, der Rest in den nächsten Bildern. Alle 500 Zeilen eines
        // großen Ordners auf einmal hielten am Handy die Seite rund 300 ms an; so kommt das erste Bild gleich.
        const stand = this._zeilenStand = (this._zeilenStand || 0) + 1;
        const SOFORT = 40, STUECK = 60;
        visible.slice(0, SOFORT).forEach(entry => list.append(this.makeRow(entry)));
        const weiter = ab => {
            if (stand !== this._zeilenStand || ab >= visible.length || !list.isConnected) return;
            const teil = document.createDocumentFragment();
            visible.slice(ab, ab + STUECK).forEach(entry => teil.append(this.makeRow(entry)));
            list.append(teil);
            requestAnimationFrame(() => window.setTimeout(() => weiter(ab + STUECK), 0));
        };
        if (visible.length > SOFORT) requestAnimationFrame(() => window.setTimeout(() => weiter(SOFORT), 0));
        if (!visible.length) {
            const empty = document.createElement('div'); empty.className = 'Datein-empty';
            empty.textContent = this.search ? 'Keine passenden Einträge gefunden.' : this.inTrash ? 'Der Papierkorb ist leer.' : 'Dieser Ordner ist leer. Erstelle einen Ordner oder lade Dateien hoch.';
            list.append(empty);
        }
        if (count) count.textContent = visible.length === 1 ? '1 Element' : `${visible.length} Elemente`;
        this.root.querySelector('[data-action="upload"]').hidden = this.inTrash;
        this.root.querySelector('[data-action="create"]').hidden = this.inTrash;
        this.root.querySelector('[data-action="trash"]').classList.toggle('is-active', this.inTrash);
    },

    makeRow(entry) {
        const row = document.createElement('div'); row.className = 'Datein-row'; row.setAttribute('role', 'listitem');
        const open = document.createElement('button'); open.type = 'button'; open.className = 'Datein-open';
        const icon = document.createElement('span'); icon.className = `Datein-item-icon ${entry.kind === 'folder' ? 'is-folder' : 'is-file'}`;
        const iconImage = document.createElement('img');
        const folderIcon = this.categories.find(([name]) => name === entry.name)?.[1] || 'home_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg';
        iconImage.src = entry.kind === 'folder'
            ? `/Res/Bild/Icon/Datein/Folder/${folderIcon}`
            : this.fileIcon(entry);
        iconImage.alt = '';
        icon.append(iconImage);
        const details = document.createElement('span'); details.className = 'Datein-item-details';
        const name = document.createElement('span'); name.className = 'Datein-item-name'; name.textContent = entry.name;
        const meta = document.createElement('span'); meta.className = 'Datein-item-meta'; meta.textContent = entry.kind === 'folder' ? 'Ordner' : `${this.formatSize(entry.size)} · ${entry.mime || 'Datei'}`;
        details.append(name, meta); open.append(icon, details);
        open.addEventListener('click', () => {
            if (this.inTrash) return;
            if (entry.kind === 'folder') { this.folderId = entry.id; this.render(); }
            else this.openFile(entry);
        });
        row.append(open);
        if (this.inTrash) this.addAction(row, 'Wiederherstellen', '↶', () => this.restore(entry));
        else if (entry.kind === 'file') this.addAction(row, 'Herunterladen', '↓', () => this.download(entry));
        if (!this.inTrash) {
            // 🔐 Privat: kommt in keinen Export (Sicherung.js) – bei Ordnern alles darin
            row.classList.toggle('is-privat', Boolean(entry.privat));
            this.addAction(row, entry.privat ? 'Privat – wird nie exportiert (Klick hebt das auf)' : 'Privat machen – nie exportieren', entry.privat ? '🔐' : '🔓', () => this.togglePrivat(entry));
            row.lastElementChild.classList.toggle('is-privat', Boolean(entry.privat));
        }
        this.addAction(row, 'Umbenennen', '✎', () => this.rename(entry));
        this.addAction(row, this.inTrash ? 'Endgültig löschen' : 'In Papierkorb verschieben', '×', () => this.inTrash ? this.deletePermanently(entry) : this.trashEntry(entry), true);
        return row;
    },
    addAction(row, label, glyph, action, danger = false) {
        const button = document.createElement('button'); button.type = 'button'; button.className = `Datein-action${danger ? ' is-danger' : ''}`;
        button.title = label; button.setAttribute('aria-label', label); button.textContent = glyph; button.addEventListener('click', action); row.append(button);
    }
};

window.Dateinmanager = Dateinmanager;

// Backwards compatibility for older markup that may still call this name.
function ertstellen_button() { return Dateinmanager.createFolder(); }
