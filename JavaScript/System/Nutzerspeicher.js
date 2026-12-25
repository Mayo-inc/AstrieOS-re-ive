const Nutzerspeicher = {
    STORAGE_KEY: 'astrieos_user_settings',
    // Einzige Quelle für Lautstärke-Standardwerte (Einstellungen, Mediaplayer, Fenster-Player, Soundeffekte).
    AUDIO_DEFAULTS: {
        musicVolume: 60,    // Gesamtlautstärke
        inactiveVolume: 42, // Gesamtlautstärke (Fenster inaktiv)
        effectVolume: 28,   // Sound effekt
        playerVolume: 12    // Musik (Mediaplayer)
    },
    ACCOUNTS_KEY: 'astrieos_user_accounts',
    ACTIVE_ACCOUNT_KEY: 'astrieos_active_account',
    WALLPAPERS_KEY: 'astrieos_wallpapers',
    WALLPAPER_DB_NAME: 'astrieos_wallpaper_files',
    WALLPAPER_DB_STORE: 'wallpapers',
    _wallpaperDatabasePromise: null,
    _wallpaperStorageReady: null,
    _wallpaperObjectUrls: new Map(),
    _materialYouSyncId: 0,
    _materialYouLiveTimer: null,
    _materialYouLastSavedAt: 0,
    _appliedPaletteKey: null,
    MATERIAL_YOU_DEFAULT: '#bd82eb',

    /**
     * Initialisiert das Nutzerspeicher-System
     */
    init() {
        // Lade gespeicherte Einstellungen beim Start
        const settings = this.laden();
        this._attachMaterialYouPaletteControls();
        this._attachMaterialYouLiveControls();
        this._attachDeleteAllDataControl();
        // Bei „Cover-Art“ als Farbquelle neu synchronisieren, sobald der Mediaplayer das Cover wechselt.
        window.addEventListener('astrie-cover-art', () => {
            if (this.laden().materialYouSource === 'cover') this.syncMaterialYou();
        });
        document.addEventListener('settings-template-ready', () => {
            this._attachMaterialYouPaletteControls();
            this._attachMaterialYouLiveControls();
            this._attachDeleteAllDataControl();
        }, { once: true });

        // Initialisiere Konten-System
        this.initialisiereKonten();
        window.UserStatus?.init?.();

        this._wallpaperStorageReady = this._initializeWallpaperStorage()
            .then(() => this._restoreSavedBackground())
            .catch(error => {
                console.error('[Nutzerspeicher] Wallpaper-Speicher konnte nicht initialisiert werden:', error);
                return this._restoreSavedBackground().catch(restoreError => {
                    console.error('[Nutzerspeicher] Gespeicherter Hintergrund konnte nicht wiederhergestellt werden:', restoreError);
                });
            })
            .then(() => {
                this.syncMaterialYou();
                return true;
            });

        console.log('[Nutzerspeicher] Initialisiert. Einstellungen:', settings);
    },

    _attachDeleteAllDataControl() {
        const button = document.getElementById('delete-all-data');
        if (!button || button.dataset.bound) return;
        button.dataset.bound = 'true';
        button.addEventListener('click', async () => {
            if (button.disabled) return;
            const message = 'Wirklich ALLE AstrieOS-Daten und gespeicherten Hintergründe löschen?';
            const confirmed = window.Popup
                ? await window.Popup.confirm(message, {
                    title: 'Alle Daten löschen',
                    type: 'error',
                    confirmLabel: 'Alles löschen',
                    danger: true
                })
                : window.confirm(message);
            if (!confirmed) return;

            button.disabled = true;
            try {
                await this._closeDatabasesForDeleteAll();
                await this._deleteDatabase(this.WALLPAPER_DB_NAME);
                await this._deleteDatabase('astrieos_mediaplayer');
                await this._deleteDatabase('astrieos_dateien');
                await this._deleteDatabase('astrieos_mods');
                localStorage.clear();
                sessionStorage.clear();
                window.location.assign('/');
            } catch (error) {
                console.error('[Nutzerspeicher] Daten konnten nicht vollständig gelöscht werden:', error);
                button.disabled = false;
                const message = error.name === 'BlockedError'
                    ? 'Ein anderer AstrieOS-Tab verwendet noch lokale Daten. Schließe die anderen AstrieOS-Tabs und versuche es erneut.'
                    : `Die Daten konnten nicht vollständig gelöscht werden. ${error.message || ''}`;
                if (window.Popup) await window.Popup.alert(message, {
                    title: 'Löschen fehlgeschlagen',
                    type: 'error'
                });
                else window.alert(message);
            }
        });
    },

    async _closeDatabasesForDeleteAll() {
        if (this._wallpaperDatabasePromise) {
            try { (await this._wallpaperDatabasePromise).close(); } catch {}
            this._wallpaperDatabasePromise = null;
        }
        window.Dateinmanager?.closeDatabase?.();
        await window.Mediaplayer?.closeDB?.();
        window.AstrieMods?.schliessen?.();
    },

    _deleteDatabase(name) {
        return new Promise((resolve, reject) => {
            const request = indexedDB.deleteDatabase(name);
            request.onsuccess = () => resolve();
            request.onerror = () => reject(request.error || new Error(`Datenbank „${name}“ konnte nicht gelöscht werden.`));
            request.onblocked = () => {
                const error = new Error(`Datenbank „${name}“ wird von einem anderen Tab verwendet.`);
                error.name = 'BlockedError';
                reject(error);
            };
        });
    },

    /**
     * Initialisiert das Konto-System und erstellt ein Gast-Konto falls keins existiert
     */
    initialisiereKonten() {
        const konten = this.getAlleKonten();
        
        // Wenn keine Konten existieren, erstelle ein Gast-Konto
        if (konten.length === 0) {
            this.erstelleKonto('Gast!');
            console.log('[Nutzerspeicher] Gast-Konto automatisch erstellt');
        }
        
        // Stelle sicher, dass ein aktives Konto gesetzt ist
        let aktivesKonto = this.getAktivesKonto();
        if (!aktivesKonto && konten.length > 0) {
            this.setAktivesKonto(konten[0].id);
            aktivesKonto = konten[0];
        }
        
        // Aktualisiere UI mit aktivem Konto
        if (aktivesKonto) {
            this.aktualisiereUIMitKonto(aktivesKonto);
        }
    },

    /**
     * Aktualisiert die UI mit den Daten des aktiven Kontos
     * @param {Object} konto - Das Konto-Objekt
     */
    aktualisiereUIMitKonto(konto, { animate = false } = {}) {
        const usernameElement = document.getElementById('username');
        const userpfpElement = document.getElementById('userpfp');
        const userbannerElement = document.getElementById('userbanner');
        const defaultBanner = '/Res/Bild/Hintergrund/Default-Banner.png';
        
        if (usernameElement) {
            usernameElement.textContent = konto.username || 'Gast!';
        }
        
        if (userpfpElement) {
            userpfpElement.src = konto.profilbildUrl || '/Res/Bild/Logo/AddText_07-03-07.27.32.png';
        }

        if (userbannerElement) {
            userbannerElement.onerror = () => {
                userbannerElement.onerror = null;
                userbannerElement.src = defaultBanner;
            };
            userbannerElement.src = konto.bannerUrl || defaultBanner;
        }

        if (animate) {
            const profile = document.querySelector('.Nutzerui');
            if (profile) {
                profile.classList.remove('is-account-switching');
                requestAnimationFrame(() => {
                    profile.classList.add('is-account-switching');
                    window.setTimeout(() => profile.classList.remove('is-account-switching'), 1100);
                });
            }
        }
        
        console.log('[Nutzerspeicher] UI aktualisiert mit Konto:', konto.username);
    },

    speichern(einstellungen) {
        try {
            localStorage.setItem(this.STORAGE_KEY, JSON.stringify(einstellungen));
            console.log('[Nutzerspeicher] Einstellungen gespeichert:', einstellungen);
            return true;
        } catch (error) {
            console.error('[Nutzerspeicher] Fehler beim Speichern:', error);
            return false;
        }
    },

    /**
     * Lädt Einstellungen aus localStorage
     */
    laden() {
        try {
            const gespeichert = localStorage.getItem(this.STORAGE_KEY);
            return gespeichert ? JSON.parse(gespeichert) : {};
        } catch (error) {
            console.error('[Nutzerspeicher] Fehler beim Laden:', error);
            return {};
        }
    },

    // Schneller Lesezugriff für Stellen, die oft laufen (z. B. pro Frame):
    // nur neu parsen, wenn sich der gespeicherte Text geändert hat.
    _settingsCache: { raw: undefined, data: {} },

    _cachedSettings() {
        let raw = null;
        try { raw = localStorage.getItem(this.STORAGE_KEY); } catch {}
        if (raw !== this._settingsCache.raw) {
            let data = {};
            try { data = raw ? JSON.parse(raw) : {}; } catch (error) {
                console.error('[Nutzerspeicher] Fehler beim Laden:', error);
            }
            this._settingsCache = { raw, data };
        }
        return this._settingsCache.data;
    },

    // Lautstärke-Einstellung in Prozent (0–100), mit dem gemeinsamen Standardwert.
    audioSetting(key) {
        const fallback = this.AUDIO_DEFAULTS[key] ?? 0;
        const value = Number(this.getSetting(key, fallback));
        return Math.max(0, Math.min(100, Number.isFinite(value) ? value : fallback));
    },

    getSetting(key, fallback = null) {
        const settings = this._cachedSettings();
        if (!Object.prototype.hasOwnProperty.call(settings, key)) return fallback;
        const value = settings[key];
        // Objekte kopieren, damit Aufrufer den Cache nicht versehentlich verändern.
        return value && typeof value === 'object' ? structuredClone(value) : value;
    },

    setSetting(key, value) {
        const settings = this.laden();
        settings[key] = value;
        this.speichern(settings);
        return value;
    },

    setMaterialYouEnabled(enabled) {
        const settings = this.laden();
        settings.materialYouEnabled = Boolean(enabled);
        this.speichern(settings);
        this.syncMaterialYou();
        // Alle Anzeigen (Einstellungen, Orbit-Panel, Menü) melden sich hier an – egal, wo umgeschaltet wurde
        window.dispatchEvent(new CustomEvent('astrie-material-you', { detail: { enabled: settings.materialYouEnabled } }));
        return settings.materialYouEnabled;
    },

    setMaterialYouSource(source) {
        const settings = this.laden();
        settings.materialYouSource = source === 'cover' ? 'cover' : 'wallpaper';
        this.speichern(settings);
        this.syncMaterialYou();
        window.dispatchEvent(new CustomEvent('astrie-material-you', { detail: { source: settings.materialYouSource } }));
        return settings.materialYouSource;
    },

    setMaterialYouPalette(name) {
        const settings = this.laden();
        settings.materialYouPaletteName = name;
        settings.materialYouPalette = this._createMaterialYouPalette(settings.materialYouColor || this.MATERIAL_YOU_DEFAULT, name);
        this.speichern(settings);
        this.syncMaterialYou();
        this._renderMaterialYouPaletteControls();
        return name;
    },

    _attachMaterialYouPaletteControls() {
        const menu = document.getElementById('Materialyou-palettes');
        if (!menu) return;
        menu.querySelectorAll('[data-material-you-palette]').forEach(button => {
            if (button.dataset.bound) return;
            button.dataset.bound = 'true';
            button.addEventListener('click', () => {
                this.setMaterialYouPalette(button.dataset.materialYouPalette);
                menu.classList.remove('Open');
                document.getElementById('Palette-toggle')?.setAttribute('aria-expanded', 'false');
            });
        });
        this._renderMaterialYouPaletteControls();
    },

    _renderMaterialYouPaletteControls() {
        const menu = document.getElementById('Materialyou-palettes');
        if (!menu) return;
        const settings = this.laden();
        const selected = settings.materialYouPaletteName || 'Farbenfroh';
        const baseColor = settings.materialYouColor || this.MATERIAL_YOU_DEFAULT;
        const name = document.getElementById('Palette-name');
        if (name) name.textContent = selected;
        menu.querySelectorAll('[data-material-you-palette]').forEach(button => {
            const palette = this._createMaterialYouPalette(baseColor, button.dataset.materialYouPalette);
            const preview = button.querySelector('.Palette-preview');
            if (preview) {
                preview.style.setProperty('--palette-preview-light', palette.light);
                preview.style.setProperty('--palette-preview-dark', palette.dark);
                preview.style.setProperty('--palette-preview-accent', palette.accent);
            }
            button.setAttribute('aria-pressed', String(button.dataset.materialYouPalette === selected));
        });
    },

    _attachMaterialYouLiveControls() {
        const toggle = document.getElementById('Materialyou-live-toggle');
        const slider = document.getElementById('Materialyou-live-interval-slider');
        const numberInput = document.getElementById('Materialyou-live-interval-input');
        const valueOutput = document.getElementById('Materialyou-live-interval-value');
        if (!toggle || !slider || !numberInput || !valueOutput) return;
        const formatInterval = value => value < 1000
            ? `${value} ms`
            : `${(value / 1000).toLocaleString((window.Sprache?.locale || 'de-DE'), { maximumFractionDigits: 2 })} Sekunden`;
        const render = () => {
            const settings = this.laden();
            const enabled = Boolean(settings.materialYouLiveEnabled);
            const configuredInterval = Number(settings.materialYouLiveInterval);
            const intervalValue = Number.isFinite(configuredInterval)
                ? Math.min(10000, Math.max(5, configuredInterval))
                : 5000;
            const status = document.getElementById('Materialyou-live-status');
            if (status) status.textContent = enabled ? 'An' : 'Aus';
            toggle.setAttribute('aria-pressed', String(enabled));
            slider.value = String(intervalValue);
            numberInput.value = String(intervalValue);
            valueOutput.textContent = formatInterval(intervalValue);
        };
        const saveInterval = value => {
            const settings = this.laden();
            const parsedValue = Number(value);
            const intervalValue = String(value).trim() && Number.isFinite(parsedValue)
                ? Math.min(10000, Math.max(5, Math.round(parsedValue)))
                : 5000;
            settings.materialYouLiveInterval = intervalValue;
            this.speichern(settings);
            render();
            this.syncMaterialYou();
        };
        if (!toggle.dataset.bound) {
            toggle.dataset.bound = 'true';
            toggle.addEventListener('click', () => {
                const settings = this.laden();
                settings.materialYouLiveEnabled = !settings.materialYouLiveEnabled;
                this.speichern(settings);
                this.syncMaterialYou();
                render();
            });
        }
        if (!slider.dataset.bound) {
            slider.dataset.bound = 'true';
            slider.addEventListener('input', () => {
                numberInput.value = slider.value;
                valueOutput.textContent = formatInterval(Number(slider.value));
            });
            slider.addEventListener('change', () => saveInterval(slider.value));
        }
        if (!numberInput.dataset.bound) {
            numberInput.dataset.bound = 'true';
            numberInput.addEventListener('input', () => {
                if (!numberInput.value) return;
                const value = Math.min(10000, Math.max(5, Number(numberInput.value)));
                slider.value = String(value);
                valueOutput.textContent = formatInterval(value);
            });
            numberInput.addEventListener('change', () => saveInterval(numberInput.value));
        }
        render();
    },

    syncMaterialYou() {
        const syncId = ++this._materialYouSyncId;
        if (this._materialYouLiveTimer) {
            clearInterval(this._materialYouLiveTimer);
            this._materialYouLiveTimer = null;
        }
        const settings = this.laden();
        const enabled = Boolean(settings.materialYouEnabled);
        const root = document.documentElement;
        root.classList.toggle('material-you-enabled', enabled);
        const variables = [
            '--material-you-light', '--material-you-light-text', '--material-you-dark', '--material-you-dark-text',
            '--material-you-accent', '--material-you-primary', '--material-you-on-primary',
            '--material-you-primary-container', '--material-you-on-primary-container',
            '--material-you-secondary', '--material-you-tertiary', '--material-you-surface',
            '--material-you-surface-variant', '--material-you-outline', '--material-you-glow'
        ];
        if (!enabled) {
            variables.forEach(name => root.style.removeProperty(name));
            this._appliedPaletteKey = null;
            window.dispatchEvent(new CustomEvent('astrie-material-you-palette', { detail: { primary: null } }));
            return;
        }

        const applyPalette = palette => {
            const roles = {
                '--material-you-light': palette.light,
                '--material-you-light-text': palette.lightText,
                '--material-you-dark': palette.dark,
                '--material-you-dark-text': palette.darkText,
                '--material-you-accent': palette.accent,
                '--material-you-primary': palette.primary,
                '--material-you-on-primary': palette.onPrimary,
                '--material-you-primary-container': palette.primaryContainer,
                '--material-you-on-primary-container': palette.onPrimaryContainer,
                '--material-you-secondary': palette.secondary,
                '--material-you-tertiary': palette.tertiary,
                '--material-you-surface': palette.surface,
                '--material-you-surface-variant': palette.surfaceVariant,
                '--material-you-outline': palette.outline,
                '--material-you-glow': palette.glow
            };
            // Gleiche Palette nicht erneut setzen: jede Änderung zeichnet die ganze Seite neu.
            const key = Object.values(roles).join('|');
            if (key === this._appliedPaletteKey) return;
            this._appliedPaletteKey = key;
            Object.entries(roles).forEach(([name, value]) => root.style.setProperty(name, value));
            // Für alles, was die Farben selbst weiterverarbeitet (z. B. die Touch-Oberfläche): neue Palette ist da.
            window.dispatchEvent(new CustomEvent('astrie-material-you-palette', { detail: { primary: palette.primary } }));
        };
        const generatedPalette = this._createMaterialYouPalette(settings.materialYouColor || this.MATERIAL_YOU_DEFAULT, settings.materialYouPaletteName);
        applyPalette(generatedPalette);
        this._renderMaterialYouPaletteControls();

        // Farbquelle: Hintergrund (Standard) oder Cover-Art des aktuellen Songs.
        // Ohne Cover (z. B. kein Song geladen) wird auf den Hintergrund zurückgefallen.
        const coverUrl = settings.materialYouSource === 'cover' && typeof Mediaplayer !== 'undefined'
            ? Mediaplayer.coverArtUrl || ''
            : '';
        const useCover = Boolean(coverUrl);
        const background = this.hintergrundLaden();
        const isVideo = !useCover && background.type === 'video';
        let media = useCover ? null : document.querySelector(isVideo ? '.Desktop-video-wallpaper' : '.Desktop-wallpaper');
        if (!useCover && !media) return;

        let frameReadFailed = false;
        const sampleFrame = () => {
            if (frameReadFailed || syncId !== this._materialYouSyncId) return;
            if (!media) return;
            if (isVideo && media.readyState < 2) return;
            if (!isVideo && !(media.naturalWidth || media.width)) return;
            try {
                const canvas = document.createElement('canvas');
                canvas.width = canvas.height = 32;
                const context = canvas.getContext('2d', { willReadFrequently: true });
                context.drawImage(media, 0, 0, 32, 32);
                const pixels = context.getImageData(0, 0, 32, 32).data;
                let red = 0, green = 0, blue = 0, weightTotal = 0;
                for (let i = 0; i < pixels.length; i += 16) {
                    const saturation = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]) - Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
                    if (pixels[i + 3] < 180) continue;
                    const weight = 0.25 + Math.min(saturation / 100, 1);
                    red += pixels[i] * weight; green += pixels[i + 1] * weight; blue += pixels[i + 2] * weight; weightTotal += weight;
                }
                if (!weightTotal) return;
                const color = `#${[red, green, blue].map(value => Math.round(value / weightTotal).toString(16).padStart(2, '0')).join('')}`;
                const latest = this.laden();
                if (!latest.materialYouEnabled || syncId !== this._materialYouSyncId) return;
                latest.materialYouColor = color;
                latest.materialYouPalette = this._createMaterialYouPalette(color, latest.materialYouPaletteName);
                applyPalette(latest.materialYouPalette);
                const now = Date.now();
                if (now - this._materialYouLastSavedAt >= 1000) {
                    this.speichern(latest);
                    this._materialYouLastSavedAt = now;
                    this._renderMaterialYouPaletteControls();
                }
            } catch (error) {
                frameReadFailed = true;
                console.info('[Nutzerspeicher] Hintergrundframe nicht auslesbar; aktuelle Akzentfarbe bleibt erhalten.', error);
            }
        };

        if (useCover) {
            // Cover außerhalb des Hauptthreads dekodieren und gleich auf 32×32 verkleinern,
            // und erst in einem ruhigen Moment – nicht im selben Frame wie der Songwechsel/Crossfade.
            const sampleCover = () => {
                if (syncId !== this._materialYouSyncId) return;
                const fallback = () => {
                    const image = new Image();
                    image.decoding = 'async';
                    image.addEventListener('load', () => { media = image; sampleFrame(); }, { once: true });
                    image.src = coverUrl;
                };
                if (typeof createImageBitmap !== 'function') return fallback();
                fetch(coverUrl)
                    .then(response => response.blob())
                    .then(blob => createImageBitmap(blob, { resizeWidth: 32, resizeHeight: 32, resizeQuality: 'medium' }))
                    .then(bitmap => {
                        media = bitmap;
                        sampleFrame();
                        bitmap.close?.();
                    })
                    .catch(fallback);
            };
            if (typeof requestIdleCallback === 'function') requestIdleCallback(sampleCover, { timeout: 1500 });
            else window.setTimeout(sampleCover, 200);
            return;
        }

        if (isVideo) {
            if (media.readyState >= 2) sampleFrame();
            else media.addEventListener('loadeddata', sampleFrame, { once: true });
        } else if (media.complete && media.naturalWidth) {
            sampleFrame();
        } else {
            media.addEventListener('load', sampleFrame, { once: true });
        }

        const isLiveWallpaper = !useCover && (isVideo || background.type === 'live');
        if (isLiveWallpaper && settings.materialYouLiveEnabled) {
            const configuredInterval = Number(settings.materialYouLiveInterval);
            const interval = Number.isFinite(configuredInterval)
                ? Math.min(10000, Math.max(5, configuredInterval))
                : 5000;
            this._materialYouLiveTimer = setInterval(sampleFrame, interval);
        }
    },

    _createMaterialYouPalette(hex, paletteName = 'Farbenfroh') {
        const value = hex.replace('#', '');
        const red = parseInt(value.slice(0, 2), 16) / 255;
        const green = parseInt(value.slice(2, 4), 16) / 255;
        const blue = parseInt(value.slice(4, 6), 16) / 255;
        const max = Math.max(red, green, blue), min = Math.min(red, green, blue);
        const delta = max - min;
        let hue = 0;
        if (delta) {
            if (max === red) hue = ((green - blue) / delta) % 6;
            else if (max === green) hue = (blue - red) / delta + 2;
            else hue = (red - green) / delta + 4;
        }
        hue = (hue * 60 + 360) % 360;
        const measuredSaturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * ((max + min) / 2) - 1));
        const paletteStyles = {
            'Farbenfroh': { saturation: 0.68, light: 0.76, dark: 0.40, accent: 0.66, hueShift: 0 },
            'Dominant': { saturation: Math.max(0.36, Math.min(0.62, measuredSaturation || 0.50)), light: 0.72, dark: 0.38, accent: 0.64, hueShift: 0 },
            'Am Hellsten': { saturation: 0.58, light: 0.88, dark: 0.52, accent: 0.76, hueShift: 0 },
            'Am Dunkelsten': { saturation: 0.68, light: 0.62, dark: 0.28, accent: 0.56, hueShift: 0 },
            'Am meisten gesättigten': { saturation: 0.90, light: 0.74, dark: 0.38, accent: 0.62, hueShift: 0 },
            'Am wenigsten gesättigten': { saturation: 0.24, light: 0.78, dark: 0.42, accent: 0.70, hueShift: 0 },
            'Am lebendigsten': { saturation: 0.82, light: 0.72, dark: 0.36, accent: 0.64, hueShift: 18 }
        };
        const style = paletteStyles[paletteName] || paletteStyles.Farbenfroh;
        hue = (hue + style.hueShift) % 360;
        const saturation = style.saturation;
        const toHex = lightness => {
            const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
            const section = hue / 60;
            const x = chroma * (1 - Math.abs(section % 2 - 1));
            const [r, g, b] = section < 1 ? [chroma, x, 0] : section < 2 ? [x, chroma, 0] : section < 3 ? [0, chroma, x] : section < 4 ? [0, x, chroma] : section < 5 ? [x, 0, chroma] : [chroma, 0, x];
            const match = lightness - chroma / 2;
            return `#${[r, g, b].map(channel => Math.round((channel + match) * 255).toString(16).padStart(2, '0')).join('')}`;
        };
        const tone = (lightness, toneHue = hue, toneSaturation = saturation) => {
            const chroma = (1 - Math.abs(2 * lightness - 1)) * toneSaturation;
            const section = ((toneHue % 360) + 360) % 360 / 60;
            const x = chroma * (1 - Math.abs(section % 2 - 1));
            const [r, g, b] = section < 1 ? [chroma, x, 0] : section < 2 ? [x, chroma, 0] : section < 3 ? [0, chroma, x] : section < 4 ? [0, x, chroma] : section < 5 ? [x, 0, chroma] : [chroma, 0, x];
            const match = lightness - chroma / 2;
            return `#${[r, g, b].map(channel => Math.round((channel + match) * 255).toString(16).padStart(2, '0')).join('')}`;
        };
        const mix = (first, second, amount) => {
            const a = first.slice(1).match(/.{2}/g).map(channel => parseInt(channel, 16));
            const b = second.slice(1).match(/.{2}/g).map(channel => parseInt(channel, 16));
            return `#${a.map((channel, index) => Math.round(channel * (1 - amount) + b[index] * amount).toString(16).padStart(2, '0')).join('')}`;
        };
        const luminance = color => color.slice(1).match(/.{2}/g).map(channel => parseInt(channel, 16) / 255)
            .map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
            .reduce((sum, channel, index) => sum + channel * [0.2126, 0.7152, 0.0722][index], 0);
        const light = toHex(style.light);
        const dark = toHex(style.dark);
        const primary = tone(style.accent);
        const primaryContainer = tone(Math.max(0.30, style.dark - 0.025));
        const secondary = tone(0.70, hue + 34, Math.max(0.38, saturation * 0.72));
        const tertiary = tone(0.72, hue + 184, Math.max(0.34, saturation * 0.66));
        const glowRgb = primary.slice(1).match(/.{2}/g).map(channel => parseInt(channel, 16)).join(' ');
        return {
            light,
            lightText: toHex(0.20),
            dark,
            darkText: toHex(0.96),
            accent: primary,
            primary,
            onPrimary: luminance(primary) > 0.42 ? '#21182b' : '#ffffff',
            primaryContainer,
            onPrimaryContainer: toHex(0.96),
            secondary,
            tertiary,
            surface: mix('#14131a', dark, 0.30),
            surfaceVariant: mix('#282431', dark, 0.38),
            outline: mix('#ffffff', light, 0.46),
            glow: `rgb(${glowRgb} / 0.3)`
        };
    },

    /**
     * Speichert spezifische Hintergrund-URL mit Typ
     */
    hintergrundSpeichern(url, type = 'static', wallpaperId = null) {
        const einstellungen = this.laden();
        if (wallpaperId) {
            delete einstellungen.hintergrundUrl;
            einstellungen.hintergrundWallpaperId = wallpaperId;
        } else {
            delete einstellungen.hintergrundWallpaperId;
            einstellungen.hintergrundUrl = url;
        }
        einstellungen.hintergrundDatum = new Date().toISOString();
        einstellungen.backgroundType = type;
        return this.speichern(einstellungen);
    },

    /**
     * Lädt Hintergrund-URL und Typ
     */
    hintergrundLaden() {
        const einstellungen = this.laden();
        const wallpaper = einstellungen.hintergrundWallpaperId
            ? this.ladeWallpaperListe().find(item => item.id === einstellungen.hintergrundWallpaperId)
            : null;
        return {
            url: einstellungen.hintergrundUrl || wallpaper?.url || null,
            wallpaperId: einstellungen.hintergrundWallpaperId || null,
            type: einstellungen.backgroundType || 'static',
            nurLokal: Boolean(wallpaper?.nurLokal) // importiert: nie teilen
        };
    },

    /**
     * Setzt den Hintergrund auf Standard zurück
     */
    hintergrundLöschen() {
        const einstellungen = this.laden();
        delete einstellungen.hintergrundUrl;
        delete einstellungen.hintergrundWallpaperId;
        delete einstellungen.backgroundType;
        this.speichern(einstellungen);

        const standardUrl = '/Res/Bild/Hintergrund/dylan-taylor-833xr3nsO64-unsplash.jpg';
        this.ladeHintergrund(standardUrl, 'static');
        this.syncMaterialYou();
    },

    /**
     * Alias für Kompatibilität mit Einstellungen.js
     */
    standardHintergrund() {
        this.hintergrundLöschen();
    },

    /**
     * Setzt den Hintergrund direkt im DOM
     */
    ladeHintergrund(url, type = 'static') {
        const imgElement = document.querySelector('.Desktop-wallpaper');
        const videoElement = document.querySelector('.Desktop-video-wallpaper');

        if (!imgElement) return;

        const savedSettings = this.laden();
        if (videoElement) {
            videoElement.volume = Math.max(0, Math.min(100, Number(savedSettings.liveWallpaperVolume ?? 12))) / 100;
            videoElement.muted = type !== 'video' || !savedSettings.liveWallpaperAudioEnabled;
        }

        // Standard: Bild anzeigen, Video verstecken
        if (imgElement) imgElement.style.display = 'block';
        if (videoElement) {
            videoElement.style.display = 'none';
            videoElement.pause();
            videoElement.removeAttribute('src');
        }

        switch (type) {
            case 'video':
                // In der Android-App spielt die Hülle das Video; hier versteckt liefe es doppelt
                if (/[?&]nativ\b/.test(location.search)) break;
                if (videoElement) {
                    if (imgElement) imgElement.style.display = 'none';
                    videoElement.src = url;
                    videoElement.style.zIndex = '0';
                    videoElement.style.display = 'block';
                    videoElement.load();
                    videoElement.play().catch(e => {
                        // Vom Video-Wächter pausiert (Hintergrund gerade verdeckt) – kein Fehler
                        if (e?.name === 'AbortError') return;
                        console.error('[Nutzerspeicher] Video Playback Fehler:', e);
                        videoElement.style.display = 'none';
                        if (imgElement) {
                            imgElement.src = '/Res/Bild/Hintergrund/dylan-taylor-833xr3nsO64-unsplash.jpg';
                            imgElement.style.objectFit = 'cover';
                            imgElement.style.display = 'block';
                        }
                    });
                    document.dispatchEvent(new Event('background-changed'));
                }
                break;

            case 'live':
                if (imgElement) {
                    imgElement.src = url;
                    imgElement.style.objectFit = 'cover';
                    imgElement.style.display = 'block';
                }
                break;

            default:
                if (imgElement) {
                    imgElement.src = url;
                    imgElement.style.objectFit = 'cover';
                    imgElement.style.display = 'block';
                }
        }

        if (imgElement && type !== 'video') {
            imgElement.onerror = () => {
                console.error('[Nutzerspeicher] Fehler beim Laden:', url);
                imgElement.src = '/Res/Bild/Hintergrund/dylan-taylor-833xr3nsO64-unsplash.jpg';
            };
        }
        window.dispatchEvent(new CustomEvent('astrie-background-changed', { detail: { url, type } }));
        this.syncMaterialYou();
    },

    /* ===== NEUE METHODEN FÜR WALLPAPER-LISTE ===== */

    /**
     * Speichert eine Liste von Wallpapers im localStorage
     * @param {Array} wallpapers - Array von Wallpaper-Objekten
     */
    speichereWallpaperListe(wallpapers) {
        try {
            localStorage.setItem(this.WALLPAPERS_KEY, JSON.stringify(wallpapers));
            return true;
        } catch (error) {
            console.error('[Nutzerspeicher] Fehler beim Speichern der Wallpaper-Liste:', error);
            return false;
        }
    },

    /**
     * Lädt die Wallpaper-Liste aus localStorage
     * @returns {Array} Liste der Wallpapers
     */
    ladeWallpaperListe() {
        try {
            const gespeichert = localStorage.getItem(this.WALLPAPERS_KEY);
            return gespeichert ? JSON.parse(gespeichert) : [];
        } catch (error) {
            console.error('[Nutzerspeicher] Fehler beim Laden der Wallpaper-Liste:', error);
            return [];
        }
    },

    async leereWallpaperBibliothek() {
        if (this._wallpaperStorageReady) await this._wallpaperStorageReady;
        const wallpapers = this.ladeWallpaperListe();
        const database = await this._openWallpaperDatabase();
        await new Promise((resolve, reject) => {
            const transaction = database.transaction(this.WALLPAPER_DB_STORE, 'readwrite');
            transaction.objectStore(this.WALLPAPER_DB_STORE).clear();
            transaction.oncomplete = resolve;
            transaction.onerror = () => reject(transaction.error || new Error('Wallpaper-Dateien konnten nicht gelöscht werden.'));
            transaction.onabort = () => reject(transaction.error || new Error('Löschen der Wallpaper-Dateien wurde abgebrochen.'));
        });
        if (!this.speichereWallpaperListe([])) throw new Error('Wallpaper-Liste konnte nicht geleert werden.');
        for (const objectUrl of this._wallpaperObjectUrls.values()) URL.revokeObjectURL(objectUrl);
        this._wallpaperObjectUrls.clear();
        this.hintergrundLöschen();
        return wallpapers.length;
    },

    /**
     * Fügt ein Wallpaper zur Liste hinzu
     * @param {string} url - Wallpaper URL (Base64 oder Pfad)
     * @param {string} type - Typ: 'static', 'live', oder 'video'
     * @param {string} thumbnail - Optional: Thumbnail-URL
     * @param {string} name - Optional: Benutzerdefinierter Name
     * @returns {Object} Das hinzugefügte Wallpaper-Objekt
     */
    fügeWallpaperHinzu(url, type = 'static', thumbnail = null, name = null) {
        const wallpapers = this.ladeWallpaperListe();

        // Prüfe auf Duplikate
        const exists = wallpapers.some(wp => wp.url === url);
        if (exists) {
            console.log('[Nutzerspeicher] Wallpaper bereits in der Liste');
            return wallpapers.find(wp => wp.url === url);
        }

        const newWallpaper = {
            id: Date.now().toString(),
            url: url,
            type: type,
            thumbnail: thumbnail || this._generateThumbnail(url, type),
            name: name || this._generateWallpaperName(url),
            dateAdded: new Date().toISOString(),
            isCurrent: false
        };

        wallpapers.unshift(newWallpaper); // Neueste zuerst
        return this.speichereWallpaperListe(wallpapers) ? newWallpaper : null;
    },

    /**
     * Legt ein importiertes Wallpaper (Wallpaper_import.js) in die Galerie, ohne es zu aktivieren.
     * `nurLokal`: gehört jemand anderem und wird nie geteilt.
     * `web`: { einstieg, dateien: [{ pfad, blob }], eigenschaften } – dann ist `blob` nur das Bild für den Rest von AstrieOS.
     * `quelle`: { art: 'wallhaven', id, bild, seite }. `info`: was die Galerie zeigt (Hintergruende.js).
     * @returns {Promise<Object>} Das Wallpaper-Objekt. Wirft bei Fehlern und lässt dann nichts zurück.
     */
    async importiereWallpaper({ name, blob, type, vorschau = null, web = null, quelle = null, info = null }) {
        if (this._wallpaperStorageReady) await this._wallpaperStorageReady;
        const id = `wallpaper_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        const url = `indexeddb:${id}`;
        const vorschauId = vorschau ? `${id}_vorschau` : null;
        try {
            await this._storeWallpaperBlob(id, blob, type);
            if (vorschau) await this._storeWallpaperBlob(vorschauId, vorschau, 'static');
            if (web) await this._storeWallpaperRecord({ id: `${id}_web`, type: 'web', web });
            const wallpaper = {
                id, url, type, name,
                thumbnail: vorschau ? `indexeddb:${vorschauId}` : this._generateThumbnail(url, type),
                dateAdded: new Date().toISOString(),
                isCurrent: false,
                nurLokal: true,
                ...(quelle ? { quelle } : {}),
                ...(info ? { info } : {}),
                ...(web ? { web: { werte: {}, ...(web.szene ? { szene: true } : {}), ...(web.live2d ? { live2d: true } : {}) } } : {})
            };
            if (!this.speichereWallpaperListe([wallpaper, ...this.ladeWallpaperListe()])) throw new Error('Wallpaper-Metadaten konnten nicht gespeichert werden.');
            return wallpaper;
        } catch (error) {
            for (const blobId of [id, vorschauId, web && `${id}_web`]) if (blobId) await this._deleteWallpaperBlob(blobId).catch(() => {});
            throw error;
        }
    },

    /**
     * Entfernt ein Wallpaper aus der Liste
     * @param {string} id - Wallpaper-ID
     * @returns {boolean} Erfolg
     */
    async entferneWallpaper(id) {
        let wallpapers = this.ladeWallpaperListe();
        const index = wallpapers.findIndex(wp => wp.id === id);

        if (index === -1) {
            console.error('[Nutzerspeicher] Wallpaper nicht gefunden:', id);
            return false;
        }

        const [entfernt] = wallpapers.splice(index, 1);
        if (!this.speichereWallpaperListe(wallpapers)) return false;
        // Die Datei kann eine andere ID haben als der Galerie-Eintrag, dazu kommt evtl. ein Vorschaubild.
        const blobIds = new Set([id, ...(entfernt.web ? [`${id}_web`, `${id}_web_klein`, `${id}_web_nutzer`] : []), ...[entfernt.url, entfernt.thumbnail]
            .filter(wert => typeof wert === 'string' && wert.startsWith('indexeddb:'))
            .map(wert => wert.slice('indexeddb:'.length))]);
        for (const blobId of blobIds) {
            try {
                await this._deleteWallpaperBlob(blobId);
            } catch (error) {
                console.warn('[Nutzerspeicher] Wallpaper-Datei konnte nicht entfernt werden:', error);
            }
            const objectUrl = this._wallpaperObjectUrls.get(blobId);
            if (objectUrl) URL.revokeObjectURL(objectUrl);
            this._wallpaperObjectUrls.delete(blobId);
        }
        return true;
    },

    /**
     * Setzt ein Wallpaper als aktuellen Hintergrund
     * @param {string} id - Wallpaper-ID
     */
    async setzeWallpaperAlsAktiv(id) {
        const wallpapers = this.ladeWallpaperListe();
        const wallpaper = wallpapers.find(wp => wp.id === id);

        if (!wallpaper) {
            console.error('[Nutzerspeicher] Wallpaper nicht gefunden:', id);
            return false;
        }

        const previousSettings = this.laden();
        let resolvedUrl;
        try {
            resolvedUrl = await this.resolveWallpaperUrl(wallpaper.url);
        } catch (error) {
            console.error('[Nutzerspeicher] Wallpaper-Datei konnte nicht geladen werden:', error);
            return false;
        }

        const savedBackground = wallpaper.url.startsWith('indexeddb:')
            ? this.hintergrundSpeichern(null, wallpaper.type, id)
            : this.hintergrundSpeichern(wallpaper.url, wallpaper.type);
        if (!savedBackground) return false;

        // Aktualisiere aktiven Status
        const updatedWallpapers = wallpapers.map(wp => ({
            ...wp,
            isCurrent: wp.id === id
        }));

        if (!this.speichereWallpaperListe(updatedWallpapers)) {
            this.speichern(previousSettings);
            return false;
        }
        this.ladeHintergrund(resolvedUrl, wallpaper.type);
        this.syncMaterialYou();

        return true;
    },

    /**
     * Generiert einen Thumbnail für ein Wallpaper
     * @param {string} url - Wallpaper URL
     * @param {string} type - Typ
     * @returns {string} Thumbnail-URL
     */
    _generateThumbnail(url, type) {
        if (type === 'video') {
            // Für Videos: Erstes Frame oder Standard-Thumbnail
            return '/Res/Bild/Icon/EInstellungen/movie_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg';
        }
        return url; // Für Bilder: URL selbst als Thumbnail
    },

    /**
     * Generiert einen Namen für ein Wallpaper
     * @param {string} url - Wallpaper URL
     * @returns {string} Name
     */
    _generateWallpaperName(url) {
        if (url.includes('wallhaven')) {
            const match = url.match(/wallhaven-([a-zA-Z0-9]+)/);
            return match ? `Wallhaven-${match[1].substring(0, 8)}` : 'Wallhaven Wallpaper';
        }
        if (url.startsWith('data:')) {
            return `Benutzerdefiniert ${Date.now()}`;
        }
        return 'Mein Wallpaper';
    },

    /* ===== SPEZIALISIERTE METHODEN ===== */

    /**
     * Speichert eine Datei als Blob in IndexedDB
     * @param {File} file - Hochgeladene Datei
     * @param {string} type - Typ: 'static', 'live', oder 'video'
     * @param {Function} callback - Optional: Callback nach erfolgreichem Speichern
     * @param {boolean} einstellen - gleich als Hintergrund nehmen?
     */
    async speichereDateiAlsHintergrund(file, type = 'static', callback = null, einstellen = true) {
        try {
            const id = `wallpaper_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
            await this._storeWallpaperBlob(id, file, type);
            const name = String(file.name || '').replace(/\.[^.]{1,5}$/, '').trim().slice(0, 80);
            const addedWallpaper = this.fügeWallpaperHinzu(`indexeddb:${id}`, type, null, name || null);
            if (!addedWallpaper) throw new Error('Wallpaper-Metadaten konnten nicht gespeichert werden.');
            if (einstellen && !await this.setzeWallpaperAlsAktiv(addedWallpaper.id)) throw new Error('Wallpaper konnte nicht aktiviert werden.');
            if (callback) callback(true);
        } catch (error) {
            console.error('[Nutzerspeicher] Fehler beim Speichern des Wallpapers:', error);
            if (callback) callback(false, error);
        }
    },

    /**
     * Speichert ein Video als Wallpaper
     * @param {File} file - Hochgeladene Videodatei
     * @param {Function} callback - Optional: Callback nach erfolgreichem Speichern
     */
    speichereVideoAlsHintergrund(file, callback = null) {
        return this.speichereDateiAlsHintergrund(file, 'video', callback);
    },

    /**
     * Speichert Wallhaven-Bild-URL
     */
    async speichereWallhavenHintergrund(wallhavenUrl) {
        const direkteUrl = this.konvertiereWallhavenUrl(wallhavenUrl);
        // Füge zur Liste hinzu
        const newWallpaper = this.fügeWallpaperHinzu(direkteUrl, 'static');
        // Setze als aktiv
        if (!newWallpaper) return false;
        return this.setzeWallpaperAlsAktiv(newWallpaper.id);
    },

    /**
     * Konvertiert Wallhaven-Seiten-URL zu direkter Bild-URL
     */
    konvertiereWallhavenUrl(url) {
        // Falls bereits eine direkte URL (w.wallhaven.cc oder wallhaven.cc/full)
        if (url.includes('w.wallhaven.cc/full/') || url.includes('wallhaven.cc/full/')) {
            return url;
        }
        const match = url.match(/wallhaven\.cc\/wallpaper\/([a-zA-Z0-9]+)/);
        if (match) {
            const wallpaperId = match[1];
            return `https://w.wallhaven.cc/full/${wallpaperId.substring(0, 2)}/wallhaven-${wallpaperId}.jpg`;
        }
        if (url.includes('th.wallhaven.cc/')) {
            return url.replace('th.wallhaven.cc/', 'w.wallhaven.cc/full/')
                      .replace(/small|thumbs/, 'full');
        }
        return url;
    },


    /**
     * Erkennt den Hintergrund-Typ aus einer Datei
     * @param {File} file - Datei
     * @returns {string} Typ: 'static', 'live', oder 'video'
     */
    erkenneHintergrundTyp(file) {
        const fileName = file.name.toLowerCase();
        const fileType = file.type.toLowerCase();

        // Video-Formate
        if (fileType.startsWith('video/') ||
            fileName.endsWith('.mp4') ||
            fileName.endsWith('.webm') ||
            fileName.endsWith('.mov') ||
            fileName.endsWith('.avi') ||
            fileName.endsWith('.mkv')) {
            return 'video';
        }

        // Animierte Bildformate
        if (fileType === 'image/gif' ||
            fileType.includes('apng') ||
            fileName.endsWith('.gif') ||
            fileName.endsWith('.apng')) {
            return 'live';
        }

        // Statische Bilder
        if (fileType.startsWith('image/')) {
            return 'static';
        }

        return 'static'; // Default
    },

    // ========== KONTO-VERWALTUNG ==========

    /**
     * Erzeugt eine einzigartige Konto-ID
     * @returns {string} Einzigartige ID
     */
    _generiereKontoId() {
        return 'konto_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    },

    /**
     * Speichert alle Konten
     * @param {Array} konten - Array von Konto-Objekten
     */
    _speichereKonten(konten) {
        try {
            localStorage.setItem(this.ACCOUNTS_KEY, JSON.stringify(konten));
            console.log('[Nutzerspeicher] Konten gespeichert:', konten.length);
            return true;
        } catch (error) {
            console.error('[Nutzerspeicher] Fehler beim Speichern der Konten:', error);
            return false;
        }
    },

    /**
     * Lädt alle Konten aus dem Speicher
     * @returns {Array} Array von Konto-Objekten
     */
    getAlleKonten() {
        try {
            const gespeichert = localStorage.getItem(this.ACCOUNTS_KEY);
            return gespeichert ? JSON.parse(gespeichert) : [];
        } catch (error) {
            console.error('[Nutzerspeicher] Fehler beim Laden der Konten:', error);
            return [];
        }
    },

    /**
     * Setzt das aktive Konto
     * @param {string} kontoId - ID des aktiven Kontos
     */
    setAktivesKonto(kontoId) {
        try {
            localStorage.setItem(this.ACTIVE_ACCOUNT_KEY, kontoId);
            console.log('[Nutzerspeicher] Aktives Konto gesetzt:', kontoId);
        } catch (error) {
            console.error('[Nutzerspeicher] Fehler beim Setzen des aktiven Kontos:', error);
        }
    },

    /**
     * Gibt die ID des aktiven Kontos zurück
     * @returns {string|null} ID des aktiven Kontos oder null
     */
    getAktiveKontoId() {
        try {
            return localStorage.getItem(this.ACTIVE_ACCOUNT_KEY);
        } catch (error) {
            console.error('[Nutzerspeicher] Fehler beim Laden der aktiven Konto-ID:', error);
            return null;
        }
    },

    /**
     * Gibt das aktive Konto-Objekt zurück
     * @returns {Object|null} Das aktive Konto oder null
     */
    getAktivesKonto() {
        const kontoId = this.getAktiveKontoId();
        if (!kontoId) return null;
        
        const konten = this.getAlleKonten();
        return konten.find(k => k.id === kontoId) || null;
    },

    kontoHatPasswort(kontoId) {
        return Boolean(this.getAlleKonten().find(konto => konto.id === kontoId)?.passwordHash);
    },

    async setKontoPasswort(kontoId, password) {
        const konten = this.getAlleKonten();
        const konto = konten.find(item => item.id === kontoId);
        if (!konto) return false;

        if (!password) {
            delete konto.passwordHash;
            delete konto.passwordSalt;
        } else {
            if (!window.crypto?.subtle || !window.crypto.getRandomValues) {
                throw new Error('Sichere Passwortspeicherung wird von diesem Browser nicht unterstützt.');
            }
            const saltBytes = window.crypto.getRandomValues(new Uint8Array(16));
            const salt = Array.from(saltBytes, byte => byte.toString(16).padStart(2, '0')).join('');
            konto.passwordSalt = salt;
            konto.passwordHash = await this._derivePasswordHash(password, saltBytes);
        }

        return this._speichereKonten(konten) !== false;
    },

    async verifiziereKontoPasswort(kontoId, password) {
        const konto = this.getAlleKonten().find(item => item.id === kontoId);
        if (!konto) return false;
        if (!konto.passwordHash) return true;
        if (!window.crypto?.subtle) return false;
        const saltBytes = new Uint8Array((konto.passwordSalt || '').match(/.{1,2}/g)?.map(byte => parseInt(byte, 16)) || []);
        const hash = await this._derivePasswordHash(password, saltBytes);
        return hash === konto.passwordHash;
    },

    async _derivePasswordHash(password, saltBytes) {
        const key = await window.crypto.subtle.importKey(
            'raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']
        );
        const bits = await window.crypto.subtle.deriveBits({
            name: 'PBKDF2', salt: saltBytes, iterations: 120000, hash: 'SHA-256'
        }, key, 256);
        return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, '0')).join('');
    },

    /**
     * Erstellt ein neues Konto
     * @param {string} username - Benutzername
     * @param {string} profilbildUrl - URL des Profilbildes (optional)
     * @param {string} bannerUrl - URL des Banners (optional)
     * @returns {Object} Das erstellte Konto-Objekt
     */
    erstelleKonto(username, profilbildUrl = null, bannerUrl = null) {
        const konten = this.getAlleKonten();
        
        // Prüfe ob Benutzername bereits existiert
        const existiert = konten.some(k => k.username === username);
        if (existiert) {
            console.warn('[Nutzerspeicher] Benutzername bereits vorhanden:', username);
            return null;
        }
        
        const neuesKonto = {
            id: this._generiereKontoId(),
            username: username || 'Gast!',
            profilbildUrl: profilbildUrl || '/Res/Bild/Logo/AddText_07-03-07.27.32.png',
            bannerUrl: bannerUrl || '/Res/Bild/Hintergrund/Default-Banner.png',
            createdAt: new Date().toISOString()
        };
        
        konten.push(neuesKonto);
        this._speichereKonten(konten);
        
        // Wenn es das erste Konto ist, als aktiv setzen
        if (konten.length === 1) {
            this.setAktivesKonto(neuesKonto.id);
        }
        
        console.log('[Nutzerspeicher] Konto erstellt:', neuesKonto.username);
        return neuesKonto;
    },

    /**
     * Löscht ein Konto
     * @param {string} kontoId - ID des zu löschenden Kontos
     * @returns {boolean} Erfolg oder Misserfolg
     */
    loescheKonto(kontoId) {
        const konten = this.getAlleKonten();
        const aktiveId = this.getAktiveKontoId();
        
        // Nicht löschen, wenn nur ein Konto existiert
        if (konten.length <= 1) {
            console.warn('[Nutzerspeicher] Cannot löschen das letzte Konto');
            return false;
        }
        
        const index = konten.findIndex(k => k.id === kontoId);
        if (index === -1) {
            console.warn('[Nutzerspeicher] Konto nicht gefunden:', kontoId);
            return false;
        }
        
        konten.splice(index, 1);
        if (!this._speichereKonten(konten)) return false;
        
        // Wenn das gelöschte Konto aktiv war, wechsle zum ersten Konto
        if (aktiveId === kontoId) {
            this.setAktivesKonto(konten[0].id);
            this.aktualisiereUIMitKonto(konten[0], { animate: true });
            window.dispatchEvent(new CustomEvent('astrie-account-changed', {
                detail: {
                    kontoId: konten[0].id,
                    previousKontoId: kontoId,
                    announce: true,
                    reason: 'deleted-account-fallback'
                }
            }));
        }

        window.UserStatus?.deleteAccountProgress?.(kontoId);
        
        console.log('[Nutzerspeicher] Konto gelöscht:', kontoId);
        return true;
    },

    /**
     * Wechselt zu einem anderen Konto
     * @param {string} kontoId - ID des Kontos, zu dem gewechselt werden soll
     * @returns {boolean} Erfolg oder Misserfolg
     */
    wechsleKonto(kontoId) {
        const konten = this.getAlleKonten();
        const konto = konten.find(k => k.id === kontoId);
        
        if (!konto) {
            console.warn('[Nutzerspeicher] Konto nicht gefunden:', kontoId);
            return false;
        }
        
        const previousKontoId = this.getAktiveKontoId();
        if (previousKontoId === kontoId) return true;
        this.setAktivesKonto(kontoId);
        this.aktualisiereUIMitKonto(konto, { animate: true });
        window.dispatchEvent(new CustomEvent('astrie-account-changed', {
            detail: { kontoId, previousKontoId, announce: true, reason: 'account-switch' }
        }));
        
        console.log('[Nutzerspeicher] Zu Konto gewechselt:', konto.username);
        return true;
    },

    /**
     * Aktualisiert ein bestehendes Konto
     * @param {string} kontoId - ID des Kontos
     * @param {Object} updates - Updates für das Konto (username, profilbildUrl, bannerUrl)
     * @returns {boolean} Erfolg oder Misserfolg
     */
    aktualisiereKonto(kontoId, updates) {
        const konten = this.getAlleKonten();
        const konto = konten.find(k => k.id === kontoId);
        
        if (!konto) {
            console.warn('[Nutzerspeicher] Konto nicht gefunden:', kontoId);
            return false;
        }
        
        // Aktualisiere nur erlaubte Felder
        if (updates.username !== undefined) {
            // Prüfe ob Benutzername bereits von einem anderen Konto verwendet wird
            const NameExists = konten.some(k => k.id !== kontoId && k.username === updates.username);
            if (!NameExists) {
                konto.username = updates.username;
            }
        }
        if (updates.profilbildUrl !== undefined) {
            konto.profilbildUrl = updates.profilbildUrl;
        }
        if (updates.bannerUrl !== undefined) {
            konto.bannerUrl = updates.bannerUrl;
        }
        // Orbit-Nutzercenter: Kontofarbe (#rrggbb), Desktop zum Start ('orbit' | 're-ive'), Passwort-Hinweis für den Gretter
        if (updates.farbe !== undefined) {
            if (/^#[0-9a-f]{6}$/i.test(updates.farbe || '')) konto.farbe = updates.farbe;
            else delete konto.farbe;
        }
        if (updates.desktop !== undefined) {
            if (['orbit', 're-ive', 'expressive'].includes(updates.desktop)) konto.desktop = updates.desktop;
            else delete konto.desktop;
        }
        if (updates.passwortHinweis !== undefined) {
            const hinweis = String(updates.passwortHinweis || '').trim().slice(0, 80);
            if (hinweis) konto.passwortHinweis = hinweis;
            else delete konto.passwortHinweis;
        }
        
        if (!this._speichereKonten(konten)) return false;
        window.dispatchEvent(new CustomEvent('astrie-account-changed', { detail: { kontoId } }));
        
        // Wenn dieses Konto aktiv ist, UI aktualisieren
        if (kontoId === this.getAktiveKontoId()) {
            this.aktualisiereUIMitKonto(konto);
        }
        
        console.log('[Nutzerspeicher] Konto aktualisiert:', konto.username);
        return true;
    },

    /**
     * Gibt die Daten des aktiven Kontos zurück (für Kompatibilität mit bestehendem Code)
     * @returns {Object} Benutzerdaten mit username, profilbildUrl, bannerUrl
     */
    ladeBenutzerdaten() {
        const aktivesKonto = this.getAktivesKonto();
        
        if (aktivesKonto) {
            return {
                username: aktivesKonto.username,
                profilbildUrl: aktivesKonto.profilbildUrl,
                bannerUrl: aktivesKonto.bannerUrl
            };
        }
        
        // Fallback für Kompatibilität
        const einstellungen = this.laden();
        return {
            username: einstellungen.username || 'Gast!',
            profilbildUrl: einstellungen.profilbildUrl || '/Res/Bild/Logo/AddText_07-03-07.27.32.png',
            bannerUrl: einstellungen.bannerUrl || '/Res/Bild/Hintergrund/Default-Banner.png'
        };
    },

    /**
     * Speichert Benutzerdaten für das aktive Konto
     * @param {string} username - Benutzername
     * @param {string} profilbildUrl - URL des Profilbildes
     * @param {string} bannerUrl - URL des Banners
     */
    speichereBenutzerdaten(username, profilbildUrl, bannerUrl) {
        const aktivesKonto = this.getAktivesKonto();
        
        if (aktivesKonto) {
            this.aktualisiereKonto(aktivesKonto.id, {
                username: username,
                profilbildUrl: profilbildUrl,
                bannerUrl: bannerUrl
            });
            
            // Auch in den alten Einstellungen speichern (für Kompatibilität)
            const einstellungen = this.laden();
            einstellungen.username = username;
            einstellungen.profilbildUrl = profilbildUrl;
            einstellungen.bannerUrl = bannerUrl;
            this.speichern(einstellungen);
            
            console.log('[Nutzerspeicher] Benutzerdaten für aktives Konto gespeichert:', username);
        } else {
            console.warn('[Nutzerspeicher] Kein aktives Konto gefunden');
        }
    },

    /**
     * Löscht alle Benutzerdaten (für Kompatibilität)
     * Setzt auf Gast-Konto zurück
     */
    loescheBenutzerdaten() {
        const konten = this.getAlleKonten();
        
        // Behalte nur das Gast-Konto oder erstelle eines
        if (konten.length > 0) {
            const gastKonto = konten.find(k => k.username === 'Gast!');
            if (gastKonto) {
                // Lösche alle Konten außer Gast
                const neueKonten = konten.filter(k => k.username === 'Gast!');
                this._speichereKonten(neueKonten);
                this.setAktivesKonto(gastKonto.id);
            } else {
                // Erstelle ein Gast-Konto
                const neuesGastKonto = this.erstelleKonto('Gast!');
                if (neuesGastKonto) {
                    this.setAktivesKonto(neuesGastKonto.id);
                }
            }
        } else {
            // Erstelle ein Gast-Konto
            this.erstelleKonto('Gast!');
        }
        
        // Auch alte Einstellungen zurücksetzen (für Kompatibilität)
        const einstellungen = this.laden();
        delete einstellungen.username;
        delete einstellungen.profilbildUrl;
        delete einstellungen.bannerUrl;
        this.speichern(einstellungen);
        
        console.log('[Nutzerspeicher] Benutzerdaten gelöscht, Gast-Konto aktiv');
    },

    /**
     * Speichert eine Datei als Profilbild (für aktives Konto)
     * @param {File} file - Hochgeladene Bilddatei
     */
    speichereDateiAlsProfilbild(file, kontoId = this.getAktiveKontoId()) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = event => {
                try {
                    if (!kontoId || !this.aktualisiereKonto(kontoId, { profilbildUrl: event.target.result })) {
                        return reject(new Error('Profilbild konnte nicht gespeichert werden.'));
                    }
                    console.log('[Nutzerspeicher] Profilbild gespeichert');
                    resolve(true);
                } catch (error) {
                    reject(error);
                }
            };
            reader.onerror = () => reject(reader.error || new Error('Profilbild-Datei konnte nicht gelesen werden.'));
            reader.readAsDataURL(file);
        });
    },

    /**
     * Speichert eine Datei als Banner (für aktives Konto)
     * @param {File} file - Hochgeladene Bilddatei
     */
    speichereDateiAlsBanner(file, kontoId = this.getAktiveKontoId()) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = event => {
                try {
                    if (!kontoId || !this.aktualisiereKonto(kontoId, { bannerUrl: event.target.result })) {
                        return reject(new Error('Banner konnte nicht gespeichert werden.'));
                    }
                    console.log('[Nutzerspeicher] Banner gespeichert');
                    resolve(true);
                } catch (error) {
                    reject(error);
                }
            };
            reader.onerror = () => reject(reader.error || new Error('Banner-Datei konnte nicht gelesen werden.'));
            reader.readAsDataURL(file);
        });
    },
    _openWallpaperDatabase() {
        if (!('indexedDB' in window)) return Promise.reject(new Error('IndexedDB wird von diesem Browser nicht unterstützt.'));
        if (!this._wallpaperDatabasePromise) {
            this._wallpaperDatabasePromise = new Promise((resolve, reject) => {
                const request = indexedDB.open(this.WALLPAPER_DB_NAME, 1);
                request.onupgradeneeded = () => {
                    const database = request.result;
                    if (!database.objectStoreNames.contains(this.WALLPAPER_DB_STORE)) {
                        database.createObjectStore(this.WALLPAPER_DB_STORE, { keyPath: 'id' });
                    }
                };
                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error || new Error('IndexedDB konnte nicht geöffnet werden.'));
                request.onblocked = () => reject(new Error('IndexedDB wird durch einen anderen Tab blockiert.'));
            });
        }
        return this._wallpaperDatabasePromise;
    },

    _storeWallpaperBlob(id, blob, type) {
        return this._storeWallpaperRecord({ id, blob, type });
    },

    /** Wie viel Platz belegt jedes Wallpaper mit allem, was dazugehört? → Map(Eintrag → Bytes) */
    async wallpaperGroessen() {
        const database = await this._openWallpaperDatabase();
        const bytes = new Map();
        await new Promise((resolve, reject) => {
            const anfrage = database.transaction(this.WALLPAPER_DB_STORE, 'readonly').objectStore(this.WALLPAPER_DB_STORE).openCursor();
            anfrage.onerror = () => reject(anfrage.error);
            anfrage.onsuccess = () => {
                const c = anfrage.result;
                if (!c) { resolve(); return; }
                const { id, blob, web } = c.value;
                const dateien = web?.dateien ? (Array.isArray(web.dateien) ? web.dateien : Object.values(web.dateien).flatMap(x => x?.liste || [x])) : [];
                bytes.set(id, (blob?.size || 0) + dateien.reduce((s, d) => s + ((d?.blob || d)?.size || 0), 0));
                c.continue();
            };
        });
        const datei = wert => typeof wert === 'string' && wert.startsWith('indexeddb:') ? wert.slice('indexeddb:'.length) : '';
        return new Map(this.ladeWallpaperListe().map(w => {
            const ids = new Set([w.id, datei(w.url), datei(w.thumbnail), ...['_web', '_web_klein', '_web_nutzer'].map(t => `${w.id}${t}`)]);
            const eingebettet = String(w.url).startsWith('data:') ? Math.round(w.url.length * 0.75) : 0;
            return [w.id, [...ids].reduce((s, id) => s + (bytes.get(id) || 0), eingebettet)];
        }));
    },

    /** Einzelne Angaben zu einem Wallpaper ergänzen, ohne den Rest anzufassen */
    merkeWallpaper(id, neu) {
        const liste = this.ladeWallpaperListe(), w = liste.find(x => x.id === id);
        if (!w) return false;
        Object.assign(w, neu);
        return this.speichereWallpaperListe(liste);
    },

    /** Dateien eines Web-Wallpapers (Web_wallpaper.js) oder null. */
    async ladeWebPaket(id, teil = '') {
        const database = await this._openWallpaperDatabase();
        return new Promise((resolve, reject) => {
            const request = database.transaction(this.WALLPAPER_DB_STORE, 'readonly').objectStore(this.WALLPAPER_DB_STORE).get(`${id}_web${teil}`);
            request.onsuccess = () => resolve(request.result?.web || null);
            request.onerror = () => reject(request.error || new Error('Datei konnte nicht geladen werden.'));
        });
    },

    async _storeWallpaperRecord(record) {
        const database = await this._openWallpaperDatabase();
        return new Promise((resolve, reject) => {
            const transaction = database.transaction(this.WALLPAPER_DB_STORE, 'readwrite');
            transaction.objectStore(this.WALLPAPER_DB_STORE).put(record);
            transaction.oncomplete = () => resolve(true);
            transaction.onerror = () => reject(transaction.error || new Error('Datei konnte nicht gespeichert werden.'));
            transaction.onabort = () => reject(transaction.error || new Error('Speichern der Datei wurde abgebrochen.'));
        });
    },

    async _loadWallpaperBlob(id) {
        const database = await this._openWallpaperDatabase();
        return new Promise((resolve, reject) => {
            const request = database.transaction(this.WALLPAPER_DB_STORE, 'readonly').objectStore(this.WALLPAPER_DB_STORE).get(id);
            request.onsuccess = () => resolve(request.result?.blob || null);
            request.onerror = () => reject(request.error || new Error('Datei konnte nicht geladen werden.'));
        });
    },

    async _deleteWallpaperBlob(id) {
        const database = await this._openWallpaperDatabase();
        return new Promise((resolve, reject) => {
            const transaction = database.transaction(this.WALLPAPER_DB_STORE, 'readwrite');
            transaction.objectStore(this.WALLPAPER_DB_STORE).delete(id);
            transaction.oncomplete = () => resolve(true);
            transaction.onerror = () => reject(transaction.error || new Error('Datei konnte nicht gelöscht werden.'));
            transaction.onabort = () => reject(transaction.error || new Error('Löschen der Datei wurde abgebrochen.'));
        });
    },

    async resolveWallpaperUrl(value) {
        if (typeof value !== 'string' || !value.startsWith('indexeddb:')) return value;
        const id = value.slice('indexeddb:'.length);
        if (this._wallpaperObjectUrls.has(id)) return this._wallpaperObjectUrls.get(id);
        const blob = await this._loadWallpaperBlob(id);
        if (!blob) throw new Error('Wallpaper-Datei fehlt im lokalen Speicher.');
        const objectUrl = URL.createObjectURL(blob);
        this._wallpaperObjectUrls.set(id, objectUrl);
        return objectUrl;
    },

    async _initializeWallpaperStorage() {
        await this._openWallpaperDatabase();
        const wallpapers = this.ladeWallpaperListe();
        const settings = this.laden();
        const legacyActiveUrl = settings.hintergrundUrl;
        let activeWallpaperId = null;
        let changed = false;
        for (const wallpaper of wallpapers) {
            if (typeof wallpaper.url === 'string' && wallpaper.url.startsWith('data:')) {
                const legacyUrl = wallpaper.url;
                const blob = await (await fetch(wallpaper.url)).blob();
                await this._storeWallpaperBlob(wallpaper.id, blob, wallpaper.type);
                wallpaper.url = `indexeddb:${wallpaper.id}`;
                if (typeof wallpaper.thumbnail === 'string' && wallpaper.thumbnail.startsWith('data:')) {
                    wallpaper.thumbnail = `indexeddb:${wallpaper.id}`;
                }
                if (legacyUrl === legacyActiveUrl) activeWallpaperId = wallpaper.id;
                changed = true;
            }
        }
        if (changed && !this.speichereWallpaperListe(wallpapers)) throw new Error('Migrierte Wallpaper-Liste konnte nicht gespeichert werden.');

        if (typeof legacyActiveUrl === 'string' && legacyActiveUrl.startsWith('data:')) {
            const wallpaper = activeWallpaperId
                ? wallpapers.find(item => item.id === activeWallpaperId)
                : null;
            if (wallpaper) {
                delete settings.hintergrundUrl;
                settings.hintergrundWallpaperId = wallpaper.id;
                settings.backgroundType = wallpaper.type;
                if (!this.speichern(settings)) throw new Error('Migrierte Hintergrund-Einstellung konnte nicht gespeichert werden.');
            } else {
                const id = `wallpaper_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
                const blob = await (await fetch(legacyActiveUrl)).blob();
                await this._storeWallpaperBlob(id, blob, settings.backgroundType || 'static');
                const migrated = this.fügeWallpaperHinzu(`indexeddb:${id}`, settings.backgroundType || 'static');
                if (!migrated) throw new Error('Alter Hintergrund konnte nicht in die Galerie migriert werden.');
                delete settings.hintergrundUrl;
                settings.hintergrundWallpaperId = migrated.id;
                if (!this.speichern(settings)) throw new Error('Migrierte Hintergrund-Einstellung konnte nicht gespeichert werden.');
            }
        }
    },

    async _restoreSavedBackground() {
        const settings = this.laden();
        if (settings.hintergrundWallpaperId) {
            // The setting stores the gallery item's ID; the blob ID may differ.
            // Resolve through the gallery record first, then support older records
            // where both IDs were the same.
            const wallpaper = this.ladeWallpaperListe().find(item => item.id === settings.hintergrundWallpaperId);
            const storedUrl = wallpaper?.url || `indexeddb:${settings.hintergrundWallpaperId}`;
            const url = await this.resolveWallpaperUrl(storedUrl);
            this.ladeHintergrund(url, settings.backgroundType || wallpaper?.type);
        } else if (settings.hintergrundUrl) {
            this.ladeHintergrund(settings.hintergrundUrl, settings.backgroundType);
        }
        this.syncMaterialYou();
    },
};

window.Nutzerspeicher = Nutzerspeicher;

// Initialisiere beim Laden der Seite
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => Nutzerspeicher.init());
} else {
    Nutzerspeicher.init();
}
