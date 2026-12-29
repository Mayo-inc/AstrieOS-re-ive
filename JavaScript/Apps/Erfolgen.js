/* Local activity status and achievements. No activity data leaves the browser. */
const achievementDefinitions = [
    {
        id: 'first_visit', title: 'Erster Start', description: 'Starte AstrieOS zum ersten Mal.',
        category: 'Besuche', isUnlocked: data => data.visits >= 1,
        progress: data => ({ current: data.visits, target: 1 })
    },
    {
        id: 'return_visit', title: 'Wieder da', description: 'Komm für einen zweiten Besuch zurück.',
        category: 'Besuche', isUnlocked: data => data.visits >= 2,
        progress: data => ({ current: data.visits, target: 2 })
    },
    {
        id: 'frequent_flyer', title: 'Stammgast', description: 'Starte AstrieOS insgesamt zehnmal.',
        category: 'Besuche', isUnlocked: data => data.visits >= 10,
        progress: data => ({ current: data.visits, target: 10 })
    },
    {
        id: 'clicker', title: 'Klicker', description: 'Klicke hundertmal durch AstrieOS.',
        category: 'Aktivität', isUnlocked: data => data.clicks >= 100,
        progress: data => ({ current: data.clicks, target: 100 })
    },
    {
        id: 'super_clicker', title: 'Klicklegende', description: 'Erreiche tausend Klicks.',
        category: 'Aktivität', isUnlocked: data => data.clicks >= 1000,
        progress: data => ({ current: data.clicks, target: 1000 })
    },
    {
        id: 'afk', title: 'Kurz mal weg', description: 'Lass AstrieOS eine Minute ohne Eingabe offen.',
        category: 'Aktivität', isUnlocked: data => data.afkMilliseconds >= 60_000,
        progress: data => ({ current: data.afkMilliseconds, target: 60_000, format: formatUserDuration })
    },
    {
        id: 'long_session', title: 'Bleib noch kurz', description: 'Sammle dreißig aktive Minuten in einer Sitzung.',
        category: 'Aktivität', isUnlocked: data => data.longestSessionMilliseconds >= 30 * 60_000,
        progress: data => ({ current: data.longestSessionMilliseconds, target: 30 * 60_000, format: formatUserDuration })
    },
    {
        id: 'first_day', title: 'Ein ganzer Tag', description: 'Sammle insgesamt vierundzwanzig aktive Stunden.',
        category: 'Aktivität', isUnlocked: data => data.activeMilliseconds >= 86_400_000,
        progress: data => ({ current: data.activeMilliseconds, target: 86_400_000, format: formatUserDuration })
    },
    {
        id: 'music_jammer', title: 'Musik an', description: 'Starte zum ersten Mal einen Titel im Mediaplayer.',
        category: 'Mediaplayer', isUnlocked: data => data.musicStarts >= 1,
        progress: data => ({ current: data.musicStarts, target: 1 })
    },
    {
        id: 'playlist_regular', title: 'Auf Dauerschleife', description: 'Starte zehn Wiedergaben im Mediaplayer.',
        category: 'Mediaplayer', isUnlocked: data => data.musicStarts >= 10,
        progress: data => ({ current: data.musicStarts, target: 10 })
    },
    {
        id: 'kiai_first', title: 'Kiai-Time!', description: 'Erlebe deine erste Kiai-Time in einer osu!-Beatmap.',
        category: 'osu!', isUnlocked: data => data.kiaiStarts >= 1,
        progress: data => ({ current: data.kiaiStarts, target: 1 })
    },
    {
        id: 'kiai_regular', title: 'Sternenregen', description: 'Erlebe insgesamt 25 Kiai-Times.',
        category: 'osu!', isUnlocked: data => data.kiaiStarts >= 25,
        progress: data => ({ current: data.kiaiStarts, target: 25 })
    },
    {
        id: 'kiai_full', title: 'Bis zum Schluss', description: 'Erlebe eine Kiai-Time komplett vom Anfang bis zum Ende, ohne zu springen.',
        category: 'osu!', isUnlocked: data => data.kiaiCompleted >= 1,
        progress: data => ({ current: data.kiaiCompleted, target: 1 })
    },
    {
        id: 'kiai_styles', title: 'Fontänen-Sammler', description: 'Sieh sieben verschiedene Kiai-Stile, zum Beispiel Wellen, Feuerwerk oder Sternschnuppen.',
        category: 'osu!', isUnlocked: data => data.kiaiStyles.length >= 7,
        progress: data => ({ current: Math.min(7, data.kiaiStyles.length), target: 7 })
    },
    {
        id: 'kiai_stars', title: 'Sternenhimmel', description: 'Lass insgesamt 10.000 Sterne aus Kiai-Fontänen steigen.',
        category: 'osu!', isUnlocked: data => data.kiaiStars >= 10_000,
        progress: data => ({ current: data.kiaiStars, target: 10_000 })
    },
    {
        id: 'kiai_max', title: 'Volle Ladung', description: 'Lass eine Kiai-Fontäne mit 256 Sternen steigen.',
        category: 'osu!', isUnlocked: data => data.kiaiBiggestFountain >= 256,
        progress: data => ({ current: data.kiaiBiggestFountain, target: 256 })
    },
    {
        id: 'controller_gerate', title: 'Extra Gerät', description: 'Verbinde einen Controller mit AstrieOS.',
        category: 'Geräte', isUnlocked: data => data.gamepadConnections >= 1,
        progress: data => ({ current: data.gamepadConnections, target: 1 })
    },
    {
        id: 'mod_collector', title: 'Modding beginnt', description: 'Registriere deine erste Modding-Erweiterung.',
        category: 'Modding', isUnlocked: () => (window.DebugMenu?.modules?.length || 0) >= 1,
        progress: () => ({ current: window.DebugMenu?.modules?.length || 0, target: 1 })
    },
    {
        id: 'october', title: 'Spooky Season', description: 'Öffne AstrieOS im Oktober.',
        category: 'Saison', isUnlocked: () => new Date().getMonth() === 9,
        progress: () => ({ current: new Date().getMonth() === 9 ? 1 : 0, target: 1 })
    },
    {
        id: 'sommer', title: 'Sonnenkind', description: 'Öffne AstrieOS im Sommer (Juni bis August).',
        category: 'Saison', isUnlocked: () => [5, 6, 7].includes(new Date().getMonth()),
        progress: () => ({ current: [5, 6, 7].includes(new Date().getMonth()) ? 1 : 0, target: 1 })
    },
    {
        id: 'advent', title: 'Vorfreude', description: 'Öffne AstrieOS im Dezember.',
        category: 'Saison', isUnlocked: () => new Date().getMonth() === 11,
        progress: () => ({ current: new Date().getMonth() === 11 ? 1 : 0, target: 1 })
    },
    {
        id: 'error', title: 'Oops …', description: 'AstrieOS hat einen Fehler entdeckt.',
        category: 'Geheim', isUnlocked: data => data.errors >= 1,
        progress: data => ({ current: data.errors, target: 1 })
    },
    // Benachrichtigungen: wischen, werfen, zerbrechen (Benachrichtigen.js + Wurfphysik.js)
    {
        id: 'bn_weeee', title: 'Weeeeeeeeeeee!!!!!!!!!!!', description: 'Wirf eine Benachrichtigung mit voller Wucht quer durchs Bild.',
        category: 'Benachrichtigungen', isUnlocked: data => data.bnSchnellsterWurf >= 3200,
        progress: data => ({ current: Math.min(3200, data.bnSchnellsterWurf), target: 3200, format: value => `${Math.round(value)} px/s` })
    },
    {
        id: 'bn_nicht_gelesen', title: 'Sorry, ich konnte nicht lesen', description: 'Wirf eine Meldung weg, keine 2 Sekunden nachdem sie aufgetaucht ist.',
        category: 'Benachrichtigungen', isUnlocked: data => data.bnUngelesenWeg >= 1,
        progress: data => ({ current: data.bnUngelesenWeg, target: 1 })
    },
    {
        id: 'bn_spaeter', title: 'Später, versprochen!', description: 'Schiebe 25 Meldungen in den Verlauf.',
        category: 'Benachrichtigungen', isUnlocked: data => data.bnVerlauf >= 25,
        progress: data => ({ current: data.bnVerlauf, target: 25 })
    },
    {
        id: 'bn_flipper', title: 'Flipperautomat', description: 'Eine geworfene Meldung prallt achtmal ab, ohne dass du sie anfasst.',
        category: 'Benachrichtigungen', isUnlocked: data => data.bnMaxAbpraller >= 8,
        progress: data => ({ current: Math.min(8, data.bnMaxAbpraller), target: 8 })
    },
    {
        id: 'bn_jongleur', title: 'Jongleur', description: 'Fang eine fliegende Meldung in der Luft wieder auf.',
        category: 'Benachrichtigungen', isUnlocked: data => data.bnGefangen >= 1,
        progress: data => ({ current: data.bnGefangen, target: 1 })
    },
    {
        id: 'bn_hochstapler', title: 'Hochstapler', description: 'Fünf weggeworfene Meldungen liegen gleichzeitig herum.',
        category: 'Benachrichtigungen', isUnlocked: data => data.bnMaxHaufen >= 5,
        progress: data => ({ current: Math.min(5, data.bnMaxHaufen), target: 5 })
    },
    {
        id: 'bn_putz', title: 'Frühjahrsputz', description: 'Wirf mit „Alle wegwerfen“ mindestens zehn Meldungen auf einmal weg.',
        category: 'Benachrichtigungen', isUnlocked: data => data.bnPutz >= 10,
        progress: data => ({ current: Math.min(10, data.bnPutz), target: 10 })
    },
    {
        id: 'bn_muellabfuhr', title: 'Müllabfuhr', description: 'Wirf insgesamt hundert Meldungen weg.',
        category: 'Benachrichtigungen', isUnlocked: data => data.bnGeworfen >= 100,
        progress: data => ({ current: data.bnGeworfen, target: 100 })
    },
    {
        id: 'bn_scherben', title: 'Scherben bringen Glück', description: 'Lass eine Meldung zerbrechen (Einstellungen → Allgemein → Benachrichtigungen).',
        category: 'Geheim', isUnlocked: data => data.bnZerbrochen >= 1,
        progress: data => ({ current: data.bnZerbrochen, target: 1 })
    },
    {
        id: 'orbit_abheben', title: 'Abheben!', description: 'Schalte den Desktop-Manager Orbit zum ersten Mal ein.',
        category: 'Orbit', isUnlocked: data => data.orbitAn >= 1,
        progress: data => ({ current: Math.min(1, data.orbitAn), target: 1 })
    },
    {
        id: 'orbit_tourist', title: 'Weltraumtourist', description: 'Schau dir die Orbit-Tour bis zum Ende an.',
        category: 'Orbit', isUnlocked: data => data.orbitTour >= 1,
        progress: data => ({ current: data.orbitTour, target: 1 })
    },
    {
        id: 'orbit_kernkraft', title: 'Kernkraft', description: 'Öffne 50 Dinge über den Kern.',
        category: 'Orbit', isUnlocked: data => data.orbitKern >= 50,
        progress: data => ({ current: Math.min(50, data.orbitKern), target: 50 })
    },
    {
        id: 'orbit_sternbildner', title: 'Sternbildner', description: 'Zieh ein Fenster in ein anderes Sternbild.',
        category: 'Orbit', isUnlocked: data => data.orbitUmzug >= 1,
        progress: data => ({ current: Math.min(1, data.orbitUmzug), target: 1 })
    },
    {
        id: 'orbit_dreier', title: 'Dreier!', description: 'Wirf ein Fenster mit Schwung in ein anderes Sternbild.',
        category: 'Orbit', isUnlocked: data => data.orbitKorb >= 1,
        progress: data => ({ current: Math.min(1, data.orbitKorb), target: 1 })
    },
    {
        id: 'orbit_billard', title: 'Billard', description: 'Wirf ein Fenster so, dass es dreimal am Rand abprallt.',
        category: 'Orbit', isUnlocked: data => data.orbitFensterAbpraller >= 3,
        progress: data => ({ current: Math.min(3, data.orbitFensterAbpraller), target: 3 })
    },
    {
        id: 'orbit_yapping', title: 'Hörst du mir überhaupt zu?', description: 'Lies das komplette Gelaber hinter dem in-dev-Schild.',
        category: 'Geheim', isUnlocked: data => data.orbitYap >= 1,
        progress: data => ({ current: data.orbitYap, target: 1 })
    }
];

const UserStatus = {
    storageKey: 'astrieos-user-status-v1',
    accountStoragePrefix: 'astrieos-user-status-account-v1:',
    idleAfter: 60_000,
    achievementDefinitions,
    achievementNames: Object.fromEntries(achievementDefinitions.map(item => [item.id, item.title])),
    data: null,
    accountId: null,
    legacyMigrationPending: false,
    legacyMigrationResolved: false,
    listeners: new Set(),
    lastTick: 0,
    lastActivity: 0,
    notificationsReady: false,
    initialized: false,

    init() {
        if (this.initialized) return;
        const accountId = this._activeAccountId();
        if (!accountId) return false;
        this.initialized = true;
        const now = Date.now();
        this.accountId = accountId;
        this.data = this._loadForAccount(accountId);
        // Die Android-App macht das Web zwischendurch zu, um Speicher zu sparen: Das Wiederkommen ist kein neuer Besuch
        if (new URLSearchParams(location.search).get('wieder') !== '1') this._recordVisit(now);
        this.lastTick = now;
        this.lastActivity = now;

        try {
            if (Array.from(navigator.getGamepads?.() || []).some(Boolean)) {
                this.data.gamepadConnections = Math.max(1, this.data.gamepadConnections);
            }
        } catch { /* Gamepad access is optional. */ }

        this._updateAchievements(false);
        this._save();
        ['pointerdown', 'pointermove', 'keydown', 'touchstart'].forEach(eventName => {
            document.addEventListener(eventName, event => this._recordActivity(event), { passive: true });
        });
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) this.lastActivity = Date.now();
            this._save();
        });
        window.addEventListener('astrie-account-changed', event => {
            const nextAccountId = event.detail?.kontoId || this._activeAccountId();
            this.switchAccount(nextAccountId);
        });
        document.addEventListener('play', event => {
            if (!event.target?.matches?.('[data-music-player]')) return;
            this.data.musicStarts += 1;
            // Meistgehört: jeder Titel zählt einmal pro Start (nicht bei Pause → Weiter)
            const player = window.Mediaplayer;
            const track = player?.tracks?.[player.currentIndex];
            if (track && track.id !== this._letzterTitel) {
                this._letzterTitel = track.id;
                const titel = `${track.title || 'Unbekannt'}${track.artist ? ` – ${track.artist}` : ''}`.slice(0, 120);
                const liste = this.data.musikTitel || (this.data.musikTitel = {});
                liste[titel] = (liste[titel] || 0) + 1;
                const sortiert = Object.entries(liste).sort((a, b) => b[1] - a[1]);
                if (sortiert.length > 40) this.data.musikTitel = Object.fromEntries(sortiert.slice(0, 30));
                this._rbAbspielen(track, titel);
            }
            this._updateAchievements();
            this._saveAndNotify();
        }, true);
        // osu! Kiai-Time (Events aus Osu.js)
        window.addEventListener('astrie-kiai', event => {
            const detail = event.detail || {};
            if (detail.type === 'start') this.data.kiaiStarts += 1;
            else if (detail.type === 'end') {
                if (detail.complete) this.data.kiaiCompleted += 1;
            } else if (detail.type === 'fountain') {
                this.data.kiaiStars += Math.max(0, Number(detail.count) || 0);
                this.data.kiaiBiggestFountain = Math.max(this.data.kiaiBiggestFountain, Number(detail.configured) || 0);
                if (detail.style && !this.data.kiaiStyles.includes(detail.style)) this.data.kiaiStyles.push(detail.style);
            } else return;
            this._rbKiai(detail);
            this._updateAchievements();
            this._saveAndNotify();
        });
        // Benachrichtigungen werfen, wischen, zerbrechen (Benachrichtigen.js / Wurfphysik.js)
        window.addEventListener('astrie-wurf', event => {
            const detail = event.detail || {};
            const d = this.data;
            // Nur Benachrichtigungen zählen (keine geworfenen Browser-Tabs).
            if (detail.quelle && detail.quelle !== 'benachrichtigung') return;
            switch (detail.art) {
                case 'wurf': d.bnSchnellsterWurf = Math.max(d.bnSchnellsterWurf, Number(detail.tempo) || 0); break;
                case 'weggeworfen':
                    d.bnGeworfen += 1;
                    if (Number(detail.alterMs) < 2000) d.bnUngelesenWeg += 1;
                    break;
                case 'verlauf': d.bnVerlauf += 1; break;
                case 'abprall': d.bnMaxAbpraller = Math.max(d.bnMaxAbpraller, Number(detail.anzahl) || 0); break;
                case 'haufen': d.bnMaxHaufen = Math.max(d.bnMaxHaufen, Number(detail.anzahl) || 0); break;
                case 'gefangen': d.bnGefangen += 1; break;
                case 'putz': d.bnPutz = Math.max(d.bnPutz, Number(detail.anzahl) || 0); break;
                case 'zerbrochen': d.bnZerbrochen += 1; break;
                default: return;
            }
            if (this._updateAchievements()) this._saveAndNotify();
            else this._save();
        });
        // Orbit (Orbit.js / Orbit_hilfe.js)
        window.addEventListener('astrie-orbit', event => {
            const d = this.data;
            switch (event.detail?.art) {
                case 'an': if (d.orbitAn >= 1) return; d.orbitAn = 1; break;
                case 'tour': d.orbitTour += 1; break;
                case 'kern': d.orbitKern += 1; break;
                case 'yap': d.orbitYap += 1; break;
                case 'sternbild-wurf': d.orbitUmzug += 1; break;
                case 'fenster-korb': d.orbitKorb += 1; break;
                case 'fenster-wurf': d.orbitFensterWuerfe += 1; d.orbitFensterAbpraller = Math.max(d.orbitFensterAbpraller, Number(event.detail.abpraller) || 0); break;
                default: return;
            }
            if (this._updateAchievements()) this._saveAndNotify();
            else this._save();
        });
        window.addEventListener('gamepadconnected', () => {
            this.data.gamepadConnections = Math.max(1, this.data.gamepadConnections + 1);
            this._updateAchievements();
            this._saveAndNotify();
        });
        window.addEventListener('error', () => {
            this.data.errors += 1;
            this._updateAchievements();
            this._saveAndNotify();
        });
        window.addEventListener('pagehide', () => this._save());
        window.setInterval(() => this._tick(), 1000);
        this.notificationsReady = true;
        this._notify();
        return true;
    },

    subscribe(listener) {
        this.listeners.add(listener);
        if (this.data) listener(this.snapshot());
        return () => this.listeners.delete(listener);
    },

    snapshot() {
        const data = this.data || this._createDefaults();
        const unlocked = this.achievementDefinitions
            .filter(item => Boolean(data.achievements[item.id]))
            .map(item => item.id);
        return {
            ...data,
            activeSession: this._activeSession(Date.now()),
            unlocked,
            unlockedCount: unlocked.length,
            totalCount: this.achievementDefinitions.length,
            accountId: this.accountId
        };
    },

    _activeAccountId() {
        try {
            return window.Nutzerspeicher?.getAktiveKontoId?.()
                || localStorage.getItem('astrieos_active_account')
                || 'guest';
        } catch {
            return 'guest';
        }
    },

    _accountStorageKey(accountId) {
        return `${this.accountStoragePrefix}${encodeURIComponent(String(accountId))}`;
    },

    _createDefaults() {
        return {
            visits: 0, firstSeen: null, lastVisit: null, clicks: 0, errors: 0,
            musicStarts: 0, gamepadConnections: 0,
            kiaiStarts: 0, kiaiCompleted: 0, kiaiStars: 0, kiaiBiggestFountain: 0, kiaiStyles: [],
            bnGeworfen: 0, bnVerlauf: 0, bnSchnellsterWurf: 0, bnUngelesenWeg: 0, bnMaxAbpraller: 0,
            bnMaxHaufen: 0, bnGefangen: 0, bnPutz: 0, bnZerbrochen: 0,
            orbitAn: 0, orbitTour: 0, orbitKern: 0, orbitYap: 0, orbitUmzug: 0, orbitKorb: 0, orbitFensterAbpraller: 0, orbitFensterWuerfe: 0,
            aktivProTag: {}, musikTitel: {},
            rbMonate: {}, rbTitel: {}, // Rückblick: pro Monat (JJJJ-MM) Hörzeit, Titel, Beatmaps, Kiai
            activeMilliseconds: 0, afkMilliseconds: 0, longestSessionMilliseconds: 0,
            sessionStartActiveMilliseconds: 0, achievements: {}
        };
    },

    _normalize(saved) {
        const defaults = this._createDefaults();
        const data = { ...defaults, ...(saved || {}) };
        ['visits', 'clicks', 'errors', 'musicStarts', 'gamepadConnections', 'activeMilliseconds', 'afkMilliseconds', 'longestSessionMilliseconds',
            'kiaiStarts', 'kiaiCompleted', 'kiaiStars', 'kiaiBiggestFountain',
            'bnGeworfen', 'bnVerlauf', 'bnSchnellsterWurf', 'bnUngelesenWeg', 'bnMaxAbpraller',
            'bnMaxHaufen', 'bnGefangen', 'bnPutz', 'bnZerbrochen', 'orbitAn', 'orbitTour', 'orbitKern', 'orbitYap', 'orbitUmzug', 'orbitKorb', 'orbitFensterAbpraller', 'orbitFensterWuerfe']
            .forEach(key => {
                const value = Number(data[key]);
                data[key] = Number.isFinite(value) ? Math.max(0, value) : defaults[key];
            });
        data.kiaiStyles = Array.isArray(saved?.kiaiStyles) ? [...new Set(saved.kiaiStyles.filter(style => typeof style === 'string'))] : [];
        data.achievements = { ...defaults.achievements, ...(saved?.achievements || {}) };
        // Für das Nutzercenter: aktive Zeit pro Tag (14 Tage) und wie oft welcher Titel lief
        const zahlen = objekt => Object.fromEntries(Object.entries(objekt && typeof objekt === 'object' ? objekt : {})
            .filter(([, wert]) => Number.isFinite(Number(wert)) && Number(wert) > 0).map(([key, wert]) => [String(key).slice(0, 120), Number(wert)]));
        data.aktivProTag = zahlen(saved?.aktivProTag);
        data.musikTitel = zahlen(saved?.musikTitel);
        data.rbMonate = this._rbPruefen(saved?.rbMonate);
        data.rbTitel = Object.fromEntries(Object.entries(saved?.rbTitel && typeof saved.rbTitel === 'object' ? saved.rbTitel : {})
            .filter(([, meta]) => meta && typeof meta === 'object').slice(0, 600)
            .map(([key, meta]) => [String(key).slice(0, 120), {
                t: String(meta.t || '').slice(0, 120), a: String(meta.a || '').slice(0, 80), typ: meta.typ === 'osu' ? 'osu' : 'audio',
                m: String(meta.m || '').slice(0, 60), sb: meta.sb ? 1 : 0, id: typeof meta.id === 'string' ? meta.id.slice(0, 64) : ''
            }]));
        data.sessionStartActiveMilliseconds = data.activeMilliseconds;
        return data;
    },

    _loadForAccount(accountId) {
        this.legacyMigrationPending = false;
        try {
            const saved = localStorage.getItem(this._accountStorageKey(accountId));
            if (saved) {
                const data = this._normalize(JSON.parse(saved));
                this.legacyMigrationResolved = true;
                try { localStorage.removeItem(this.storageKey); } catch { /* The account copy is authoritative. */ }
                return data;
            }
        } catch (error) {
            console.warn('[UserStatus] Konto-Fortschritt konnte nicht gelesen werden:', error);
        }

        if (!this.legacyMigrationResolved) {
            try {
                const legacy = localStorage.getItem(this.storageKey);
                this.legacyMigrationResolved = true;
                if (legacy) {
                    this.legacyMigrationPending = true;
                    return this._normalize(JSON.parse(legacy));
                }
            } catch (error) {
                this.legacyMigrationResolved = true;
                console.warn('[UserStatus] Alter Fortschritt konnte nicht migriert werden:', error);
            }
        }
        return this._createDefaults();
    },

    _recordVisit(now) {
        this.data.visits += 1;
        this.data.firstSeen ||= now;
        this.data.lastVisit = now;
        this.data.sessionStartActiveMilliseconds = this.data.activeMilliseconds;
    },

    switchAccount(accountId) {
        const nextAccountId = String(accountId || '');
        if (!nextAccountId || !this.initialized || nextAccountId === this.accountId) return false;

        this._save();
        const now = Date.now();
        this.accountId = nextAccountId;
        this.data = this._loadForAccount(nextAccountId);
        this._rbKiaiLauf = null;
        this._recordVisit(now);
        this.lastTick = now;
        this.lastActivity = now;
        this._updateAchievements(false);
        this._save();
        this._notify();
        return true;
    },

    deleteAccountProgress(accountId) {
        if (!accountId) return false;
        try {
            localStorage.removeItem(this._accountStorageKey(accountId));
            if (String(accountId) === this.accountId) {
                this.accountId = null;
                this.data = this._createDefaults();
            }
            return true;
        } catch (error) {
            console.error('[UserStatus] Konto-Fortschritt konnte nicht gelöscht werden:', error);
            return false;
        }
    },

    _recordActivity(event) {
        if (!this.data) return;
        this.lastActivity = Date.now();
        if (event.type === 'pointerdown' && event.button !== undefined && event.button !== 0) return;
        if (event.type === 'pointerdown') {
            this.data.clicks += 1;
            if (this._updateAchievements()) this._saveAndNotify();
        }
    },

    _tick() {
        if (!this.data || !this.accountId) return;
        const now = Date.now();
        const elapsed = Math.max(0, Math.min(now - this.lastTick, 10_000));
        this.lastTick = now;
        if (!document.hidden) {
            if (now - this.lastActivity < this.idleAfter) {
                this.data.activeMilliseconds += elapsed;
                this._tagZaehlen(now, elapsed);
            }
            else this.data.afkMilliseconds += elapsed;
        }
        this.data.longestSessionMilliseconds = Math.max(this.data.longestSessionMilliseconds, this._activeSession(now));
        this._rbHoeren(now);
        this._updateAchievements();
        this._saveAndNotify();
    },

    /** Aktive Zeit des heutigen Tages; behält die letzten 14 Tage. */
    _tagZaehlen(now, ms) {
        const d = new Date(now);
        const tag = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const proTag = this.data.aktivProTag || (this.data.aktivProTag = {});
        proTag[tag] = (proTag[tag] || 0) + ms;
        const tage = Object.keys(proTag).sort();
        while (tage.length > 14) delete proTag[tage.shift()];
    },

    // ------------------------------------------------------------------ Rückblick
    // Zählt pro Kalendermonat mit, was die App „Rückblick“ (JavaScript/Apps/Rueckblick.js) zeigt:
    // Hörzeit (gesamt, je Wochentag und Stunde), Titel (Zeit + Starts), Beatmaps (mit Storyboard?) und Kiai.
    // Bleibt wie alles hier im Browser. 24 Monate, je Monat höchstens 60 Titel.

    _rbLeer() {
        return { ms: 0, tage: Array(7).fill(0), stunden: Array(24).fill(0), titel: {}, maps: {}, kiai: 0, sterne: 0, stile: {}, kiaiLang: null };
    },

    _rbPruefen(monate) {
        const zahl = wert => (Number.isFinite(Number(wert)) ? Math.max(0, Number(wert)) : 0);
        const liste = (wert, laenge) => Array.from({ length: laenge }, (_, i) => zahl(Array.isArray(wert) ? wert[i] : 0));
        const ergebnis = {};
        Object.keys(monate && typeof monate === 'object' ? monate : {}).filter(key => /^\d{4}-\d{2}$/.test(key)).sort().slice(-24).forEach(key => {
            const m = monate[key] || {};
            const titel = {};
            Object.entries(m.titel && typeof m.titel === 'object' ? m.titel : {}).slice(0, 80).forEach(([name, wert]) => {
                titel[String(name).slice(0, 120)] = { ms: zahl(wert?.ms), n: zahl(wert?.n) };
            });
            const maps = {};
            Object.entries(m.maps && typeof m.maps === 'object' ? m.maps : {}).slice(0, 2000).forEach(([name, sb]) => { maps[String(name).slice(0, 140)] = sb ? 1 : 0; });
            const stile = {};
            Object.entries(m.stile && typeof m.stile === 'object' ? m.stile : {}).forEach(([stil, n]) => { stile[String(stil).slice(0, 30)] = zahl(n); });
            const lang = m.kiaiLang && typeof m.kiaiLang === 'object' ? { ms: zahl(m.kiaiLang.ms), key: String(m.kiaiLang.key || '').slice(0, 120) } : null;
            ergebnis[key] = { ms: zahl(m.ms), tage: liste(m.tage, 7), stunden: liste(m.stunden, 24), titel, maps, kiai: zahl(m.kiai), sterne: zahl(m.sterne), stile, kiaiLang: lang };
        });
        return ergebnis;
    },

    _rbMonat(now = Date.now()) {
        const d = new Date(now);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        const monate = this.data.rbMonate || (this.data.rbMonate = {});
        if (!monate[key]) {
            monate[key] = this._rbLeer();
            const keys = Object.keys(monate).sort();
            while (keys.length > 24) delete monate[keys.shift()];
        }
        return monate[key];
    },

    /** Der Titel, der gerade im Mediaplayer läuft (Schlüssel wie bei musikTitel). */
    _rbAktuell() {
        const mp = window.Mediaplayer;
        const track = mp?.tracks?.[mp.currentIndex];
        if (!track) return null;
        return { track, key: `${track.title || 'Unbekannt'}${track.artist ? ` – ${track.artist}` : ''}`.slice(0, 120) };
    },

    _rbTitelMerken(track, key) {
        const meta = this.data.rbTitel || (this.data.rbTitel = {});
        const osu = track.type === 'osu';
        meta[key] = {
            t: String(track.title || 'Unbekannt').slice(0, 120),
            a: String(track.artist && track.artist !== 'Unbekannt' ? track.artist : '').slice(0, 80),
            typ: osu ? 'osu' : 'audio',
            m: osu ? String(track.beatmap?.creator || '').slice(0, 60) : '',
            sb: osu && (track.files || []).some(datei => /\.osb$/i.test(datei?.name || '')) ? 1 : 0,
            id: String(track.id || '').slice(0, 64)
        };
        const keys = Object.keys(meta);
        if (keys.length > 500) {
            const gebraucht = new Set(Object.values(this.data.rbMonate || {}).flatMap(monat => Object.keys(monat.titel || {})));
            keys.filter(name => !gebraucht.has(name) && name !== key).forEach(name => delete meta[name]);
        }
    },

    /** Ein Titel startet: zählt für Top 5 und – bei osu! – als gehörte Beatmap. */
    _rbAbspielen(track, key) {
        const monat = this._rbMonat();
        const eintrag = monat.titel[key] || (monat.titel[key] = { ms: 0, n: 0 });
        eintrag.n += 1;
        this._rbTitelMerken(track, key);
        if (track.type === 'osu') {
            const setId = Number(track.beatmap?.beatmapSetId) || 0;
            monat.maps[setId ? `set:${setId}` : key.slice(0, 140)] = this.data.rbTitel[key].sb;
        }
        const titel = Object.entries(monat.titel);
        if (titel.length > 60) {
            titel.sort((a, b) => b[1].ms - a[1].ms || b[1].n - a[1].n);
            monat.titel = Object.fromEntries(titel.slice(0, 50));
        }
    },

    /** Läuft gerade Musik? Dann zählt die Zeit seit dem letzten Tick (auch im Hintergrund-Tab). */
    _rbHoeren(now) {
        const vorher = this._rbLetzt || now;
        this._rbLetzt = now;
        const audio = window.Mediaplayer?.audio;
        if (!audio || audio.paused || audio.ended) return;
        const ms = Math.min(Math.max(0, now - vorher), 65_000);
        const aktuell = ms && this._rbAktuell();
        if (!aktuell) return;
        const monat = this._rbMonat(now);
        const d = new Date(now);
        monat.ms += ms;
        monat.tage[(d.getDay() + 6) % 7] += ms;
        monat.stunden[d.getHours()] += ms;
        const eintrag = monat.titel[aktuell.key] || (monat.titel[aktuell.key] = { ms: 0, n: 0 });
        eintrag.ms += ms;
        if (!this.data.rbTitel?.[aktuell.key]) this._rbTitelMerken(aktuell.track, aktuell.key);
    },

    /** Kiai pro Monat: Anzahl, Sterne, Stile und die längste (gemessen in Song-Zeit). */
    _rbKiai(detail) {
        const monat = this._rbMonat();
        const audio = window.Mediaplayer?.audio;
        if (detail.type === 'start') {
            monat.kiai += 1;
            this._rbKiaiLauf = { songMs: (audio?.currentTime || 0) * 1000, key: this._rbAktuell()?.key || '', stil: null };
        } else if (detail.type === 'fountain') {
            monat.sterne += Math.max(0, Number(detail.count) || 0);
            const lauf = this._rbKiaiLauf;
            if (detail.style && lauf && lauf.stil !== detail.style) {
                lauf.stil = detail.style;
                monat.stile[detail.style] = (monat.stile[detail.style] || 0) + 1;
            }
        } else if (detail.type === 'end') {
            const lauf = this._rbKiaiLauf;
            this._rbKiaiLauf = null;
            const ms = lauf && audio ? audio.currentTime * 1000 - lauf.songMs : 0;
            if (lauf?.key && ms > 0 && ms < 600_000 && (!monat.kiaiLang || ms > monat.kiaiLang.ms)) monat.kiaiLang = { ms: Math.round(ms), key: lauf.key };
        }
    },

    _activeSession(now) {
        if (!this.data) return 0;
        return this.data.activeMilliseconds - this.data.sessionStartActiveMilliseconds +
            (!document.hidden && now - this.lastActivity < this.idleAfter ? Math.max(0, now - this.lastTick) : 0);
    },

    _updateAchievements(announce = this.notificationsReady) {
        let changed = false;
        this.achievementDefinitions.forEach(item => {
            const unlocked = item.isUnlocked(this.data, this);
            if (this._unlock(item.id, unlocked, announce)) changed = true;
        });
        return changed;
    },

    _unlock(id, condition, announce) {
        if (!condition || this.data.achievements[id]) return false;
        this.data.achievements[id] = Date.now(); // Zeitpunkt (ältere Einträge sind nur `true`)
        if (announce) {
            this._showAchievementNotification(id);
            // Für Mods (Ereignis „erfolg“)
            const erfolg = this.achievementDefinitions.find(item => item.id === id);
            window.dispatchEvent(new CustomEvent('astrie-erfolg', { detail: { name: erfolg?.title || id, beschreibung: erfolg?.description || '' } }));
        }
        return true;
    },

    _showAchievementNotification(id) {
        const achievement = this.achievementDefinitions.find(item => item.id === id);
        if (!achievement) return;
        if (window.Benachrichtigungen) {
            const gesamt = this.achievementDefinitions.length;
            const geschafft = this.achievementDefinitions.filter(item => this.data?.achievements?.[item.id]).length;
            // Vollbild-Animation (Einstellung „Erfolge zeigen als“) – die Meldung landet dann nur still im Verlauf.
            const vollbild = window.ErfolgAnimation?.moeglich?.()
                && ErfolgAnimation.zeigen({ titel: achievement.title, text: achievement.description, kategorie: achievement.category, geschafft, gesamt });
            window.Benachrichtigungen.zeigen({
                toast: !vollbild,
                ton: !vollbild,
                id: `erfolg-${id}-${Date.now().toString(36)}`,
                typ: 'trophae',
                titel: achievement.title,
                text: achievement.description,
                quelle: 'Erfolg freigeschaltet',
                fortschritt: gesamt ? geschafft / gesamt : null,
                fortschrittText: `${geschafft} von ${gesamt} Erfolgen`,
                fortschrittVon: gesamt ? Math.max(0, geschafft - 1) / gesamt : null,
                aktionen: typeof openwindow_trophy === 'function' ? [{ text: 'Erfolge ansehen', run: () => openwindow_trophy() }] : null,
                dauer: 7000
            });
            return;
        }
        let region = document.querySelector('.Achievement-notifications');
        if (!region) {
            region = document.createElement('div');
            region.className = 'Achievement-notifications';
            region.setAttribute('aria-live', 'polite');
            document.body.append(region);
        }
        const notification = document.createElement('div');
        notification.className = 'Achievement-notification';
        const copy = document.createElement('div');
        const heading = document.createElement('strong');
        const description = document.createElement('span');
        heading.textContent = 'Erfolg freigeschaltet';
        description.textContent = achievement.title;
        copy.append(heading, description);
        notification.append(copy);
        region.append(notification);
        if (typeof Sound !== 'undefined') Sound.play('menu-open');
        window.setTimeout(() => {
            notification.classList.add('is-leaving');
            window.setTimeout(() => notification.remove(), 220);
        }, 5_000);
    },

    // Console helpers: display test notifications without changing saved progress.
    testAchievement(...ids) {
        const requested = ids.flat().filter(Boolean);
        const valid = requested.filter(id => Object.hasOwn(this.achievementNames, id));
        const invalid = requested.filter(id => !Object.hasOwn(this.achievementNames, id));
        valid.forEach(id => this._showAchievementNotification(id));
        if (invalid.length) console.warn('Unbekannte Erfolgs-IDs:', invalid.join(', '));
        return valid;
    },

    unlockForTest(...ids) {
        const unlocked = this.testAchievement(...ids);
        unlocked.forEach(id => { this.data.achievements[id] = true; });
        this._saveAndNotify();
        return unlocked;
    },

    _saveAndNotify() { this._save(); this._notify(); },
    _save() {
        if (!this.accountId || !this.data) return false;
        try {
            localStorage.setItem(this._accountStorageKey(this.accountId), JSON.stringify(this.data));
            if (this.legacyMigrationPending) {
                this.legacyMigrationPending = false;
                this.legacyMigrationResolved = true;
                try { localStorage.removeItem(this.storageKey); } catch { /* The migrated account copy is already saved. */ }
            }
            return true;
        } catch { /* Storage is optional. */ return false; }
    },
    _notify() {
        const status = this.snapshot();
        this.listeners.forEach(listener => {
            try { listener(status); }
            catch (error) { console.error('[UserStatus] Status-Ansicht konnte nicht aktualisiert werden:', error); }
        });
    }
};

function formatUserDuration(milliseconds) {
    const seconds = Math.floor(milliseconds / 1000);
    const days = Math.floor(seconds / 86_400);
    const hours = Math.floor((seconds % 86_400) / 3_600);
    const minutes = Math.floor((seconds % 3_600) / 60);
    const remainingSeconds = seconds % 60;
    return days > 0
        ? `${days}:${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`
        : `${hours}:${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
}

window.UserStatus = UserStatus;
if (window.Nutzerspeicher?.getAktiveKontoId?.()) UserStatus.init();
