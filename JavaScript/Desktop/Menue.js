/* Menü der Taskleiste (Re-ive!-Desktop) in vier Stilen – Einstellungen → Display → Desktop → „Menü-Stil“:
 *  - start     Startmenü: Suche, angeheftete Apps, zuletzt geöffnete Dateien, Konto, Sperren/Neu laden
 *  - launcher  Vollbild-Launcher: große Suche, Kategorien als Chips, große App-Symbole
 *  - leiste    Seitenleiste: Konto mit Banner und Tageswerten, Jetzt läuft, Schnellschalter, Apps als Liste
 *  - faecher   Fächer: Apps fächern sich im Halbkreis aus dem Menü-Knopf, ←/→ drehen, Tippen sucht
 * Alles wird beim Öffnen frisch gebaut (Konto, Musik, Erfolge, zuletzt geöffnet sind so immer aktuell).
 * Texte aus Konten, Dateien und Musik landen nur über textContent im DOM. */
const Menue = {
    EINSTELLUNG: 'menueStil',
    STILE: ['start', 'launcher', 'leiste', 'faecher'],
    NAMEN: { start: 'Startmenü', launcher: 'Vollbild-Launcher', leiste: 'Seitenleiste', faecher: 'Fächer' },
    ZULETZT: 'zuletztGeoeffnet',
    ZULETZT_MAX: 8,
    STANDARD_BILD: '/Res/Bild/Logo/AddText_07-03-07.27.32.png',
    STANDARD_BANNER: '/Res/Bild/Hintergrund/Default-Banner.png',

    offen: false,
    root: null,
    _auswahl: 0,

    // ------------------------------------------------------------------ Stil (Einstellung)

    stil() {
        const wert = window.Nutzerspeicher?.getSetting?.(this.EINSTELLUNG, 'start');
        return this.STILE.includes(wert) ? wert : 'start';
    },

    setzen(stil) {
        if (!this.STILE.includes(stil)) return;
        window.Nutzerspeicher?.setSetting?.(this.EINSTELLUNG, stil);
        this._einstellungZeigen();
        if (this.offen) this.schliessen(true);
    },

    weiter() {
        const i = this.STILE.indexOf(this.stil());
        this.setzen(this.STILE[(i + 1) % this.STILE.length]);
    },

    _einstellungZeigen() {
        const span = document.getElementById('Menue-stil');
        const name = this.NAMEN[this.stil()];
        if (span && span.textContent !== name) span.textContent = name;
    },

    _einstellungBinden() {
        const knopf = document.getElementById('Menue-stil')?.closest('.Placeholder-btn');
        if (knopf && !knopf.dataset.menueBinden) {
            knopf.dataset.menueBinden = '1';
            knopf.setAttribute('role', 'button');
            knopf.tabIndex = 0;
            const weiter = () => {
                this.weiter();
                this._ton('default-select');
            };
            knopf.addEventListener('click', weiter);
            knopf.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    weiter();
                }
            });
        }
        this._einstellungZeigen();
    },

    // ------------------------------------------------------------------ Inhalte

    _icon: name => `/Res/Bild/Icon/Topbar/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`,
    _eicon: name => `/Res/Bild/Icon/EInstellungen/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`,

    apps() {
        const I = this._icon;
        const E = this._eicon;
        const offen = selektor => Boolean(document.querySelector(`${selektor}.Open`));
        const s = this._statistik();
        const lied = this._liedVorn();
        return [
            { id: 'einstellungen', name: 'Einstellungen', icon: I('settings'), farbe: 'b7', art: 'system', worte: 'settings optionen display audio', info: 'Display, Audio, Desktop …', los: () => { if (!offen('.Einstellungen-placeholder')) window.placeholder_setting?.(); } },
            { id: 'datein', name: 'Datein', icon: I('folder'), farbe: 'b2', art: 'medien', worte: 'dateien files ordner dateimanager', info: 'Deine Dateien', los: () => window.openDateinWindow?.() },
            { id: 'browser', name: 'Browser', icon: I('globe'), farbe: 'b3', art: 'medien', worte: 'internet web astrie browser beatmaps', info: 'Astrie Browser', los: () => window.openBrowser?.() },
            { id: 'mediaplayer', name: 'Musik', icon: I('music_note_2'), farbe: 'b4', art: 'medien', worte: 'musik music player osu songs', info: lied ? `Jetzt: ${lied.titel}` : 'Musik und osu!-Beatmaps', los: () => window.openMusikplayerPanel?.() },
            { id: 'erfolge', name: 'Erfolge', icon: I('trophy'), farbe: 'b5', art: 'system', worte: 'achievements trophäen erfolge', info: s ? `${s.erfolge} von ${s.erfolgeGesamt} freigeschaltet` : 'Deine Erfolge', los: () => window.openwindow_trophy?.() },
            { id: 'rueckblick', name: 'Rückblick', icon: I('rueckblick'), farbe: 'b8', art: 'medien', worte: 'rückblick jahr statistik hörzeit wrapped story top kiai', info: s?.hoerzeit ? `${this._dauer(s.hoerzeit)} gehört ${new Date().getFullYear()}` : 'Dein Jahr auf AstrieOS', los: () => window.openRueckblick?.() },
            { id: 'sternwarte', name: 'Sternwarte', icon: I('sternwarte'), farbe: 'b3', art: 'medien', worte: 'sterne himmel sternbilder planeten mond astronomie nacht teleskop', info: 'Der Himmel über dir', los: () => window.openSternwarte?.() },
            { id: 'studio', name: 'Astrie Studio', icon: I('studio'), farbe: 'b6', art: 'medien', worte: 'studio widgets editor desktop gestalten anpassen uhr wetter kalender bilder layout homescreen', info: 'Widgets frei auf Desktop und Handy', los: () => window.openStudio?.() },
            { id: 'klangkasten', name: 'Klangkasten', icon: I('klangkasten'), farbe: 'b8', art: 'medien', worte: 'beat beats musik machen drum pads hitsounds sequencer rhythmus kiai', info: 'Beats mit osu!-Hitsounds', los: () => window.openKlangkasten?.() },
            { id: 'lyrics', name: 'Lyrics', icon: I('lyrics'), farbe: 'b5', art: 'medien', worte: 'liedtext songtext text mitsingen karaoke untertitel musik', info: 'Mitlesen im Takt', los: () => window.openLyrics?.() },
            { id: 'nutzercenter', name: 'Nutzercenter', icon: I('person'), farbe: 'b8', art: 'system', worte: 'konto profil account nutzer', info: 'Konto, Zeit und Speicher', los: () => { if (!offen('.PLaceholder-nutzercenter')) window.placeholder_user?.(); } },
            { id: 'modbibliothek', name: 'Modding Bibliothek', icon: I('local_library'), farbe: 'b6', art: 'mods', worte: 'mods github gitlab bibliothek', info: 'Mods finden und installieren', los: () => window.openModBibliothek?.() },
            { id: 'modloader', name: 'Mod Loader', icon: I('handyman'), farbe: 'b1', art: 'mods', worte: 'mods loader an aus', info: 'Mods an- und ausschalten', los: () => window.openModLoader?.() },
            { id: 'modwerkstatt', name: 'Mod-Werkstatt', icon: I('modwerkstatt'), farbe: 'b6', art: 'mods', worte: 'mods bauen ohne code wenn dann blöcke lua werkstatt baukasten', info: 'Mods aus Wenn-dann-Blöcken', los: () => window.openModwerkstatt?.() },
            { id: 'konsole', name: 'Konsole', icon: I('konsole'), farbe: 'b1', art: 'system', worte: 'konsole terminal shell kitty bash zsh befehle cli apk pacman lua kommandozeile', info: 'Terminal mit apk und Lua', los: () => window.openKonsole?.() },
            { id: 'code', name: 'Astrie Code', icon: I('code'), farbe: 'b3', art: 'system', worte: 'code ide editor programmieren mod lua java javascript c# csharp jetbrains rider vscode vscodium entwickeln', info: 'Mods schreiben und testen', los: () => window.openCode?.() },
            { id: 'changelog', name: 'Changelog', icon: E('description'), farbe: 'b9', art: 'system', worte: 'neu updates version was ist neu', info: 'Was ist neu?', los: () => window.open_Changelogmk?.() },
            { id: 'debug', name: 'Debug-Menü', icon: E('bug_report'), farbe: 'b7', art: 'system', worte: 'debug leistung fps entwickler', info: 'Leistung und Render-Kern', los: () => window.DebugMenu?.open?.() }
        ];
    },

    _statistik() {
        const snap = window.UserStatus?.snapshot?.();
        if (!snap) return null;
        const d = new Date();
        const schluessel = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        const jahr = `${d.getFullYear()}-`;
        const hoerzeit = Object.entries(snap.rbMonate || {}).filter(([key]) => key.startsWith(jahr)).reduce((summe, [, monat]) => summe + (monat.ms || 0), 0);
        return { heute: snap.aktivProTag?.[schluessel] || 0, erfolge: snap.unlockedCount || 0, erfolgeGesamt: snap.totalCount || 0, hoerzeit };
    },

    _dauer(ms) {
        const min = Math.round((ms || 0) / 60000);
        return min >= 60 ? `${Math.floor(min / 60)} Std. ${min % 60} Min.` : `${min} Min.`;
    },

    /** Fürs Startmenü: Musik aus einem anderen Programm (Musik_helfer.js) geht vor, wenn hier nichts spielt */
    _liedVorn() { return window.MusikHelfer?.alsLied() || this._lied(); },
    _lied() {
        const mp = window.Mediaplayer;
        const track = mp?.tracks?.[mp.currentIndex];
        if (!track) return null;
        const audio = mp.audio;
        return {
            titel: track.title || 'Unbekannt',
            kuenstler: `${track.artist || 'Unbekannt'}${track.type === 'osu' ? ' · osu!' : ''}`,
            cover: mp.coverArtUrl || '',
            pause: !audio || audio.paused,
            anteil: audio?.duration ? audio.currentTime / audio.duration : 0
        };
    },

    _konto() {
        const konto = window.Nutzerspeicher?.getAktivesKonto?.() || {};
        return { name: konto.username || 'Gast!', bild: konto.profilbildUrl || this.STANDARD_BILD, banner: konto.bannerUrl || '' };
    },

    // Zuletzt geöffnete Dateien (der Dateimanager meldet sie hier an)
    zuletztMerken(eintrag, typ) {
        if (!eintrag?.id) return;
        const liste = this.zuletzt().filter(item => item.id !== eintrag.id);
        liste.unshift({ id: eintrag.id, name: eintrag.name, typ, zeit: Date.now() });
        window.Nutzerspeicher?.setSetting?.(this.ZULETZT, liste.slice(0, this.ZULETZT_MAX));
    },

    zuletzt() {
        const liste = window.Nutzerspeicher?.getSetting?.(this.ZULETZT, []);
        return Array.isArray(liste) ? liste.filter(item => item && item.id && item.name) : [];
    },

    _wann(zeit) {
        const min = Math.round((Date.now() - zeit) / 60000);
        if (min < 1) return 'gerade eben';
        if (min < 60) return `vor ${min} Min.`;
        const tage = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(zeit).setHours(0, 0, 0, 0)) / 86400000);
        return tage <= 0 ? 'heute' : tage === 1 ? 'gestern' : `vor ${tage} Tagen`;
    },

    _dateiIcon(typ) {
        const bekannt = ['text', 'code', 'audio', 'video', 'image', 'pdf', 'osu', 'model'];
        return `/Res/Bild/Icon/Window/file_${bekannt.includes(typ) ? typ : 'generic'}.svg`;
    },

    _typName(typ) {
        return { text: 'Text', code: 'Code', audio: 'Audio', video: 'Video', image: 'Bild', pdf: 'PDF', osu: 'Beatmap', model: '3D-Modell' }[typ] || 'Datei';
    },

    async _dateiOeffnen(item) {
        this.schliessen();
        try {
            await window.AstrieRuntime?.ensureWindowShell?.();
            if (!window.Dateinmanager) await window.AstrieRuntime.loadScript('/JavaScript/Apps/Dateimanager.js');
            const da = await window.Dateinmanager.oeffneNachId(item.id);
            if (da) return;
        } catch (error) {
            console.warn('[Menü] Datei konnte nicht geöffnet werden:', error);
        }
        window.Nutzerspeicher?.setSetting?.(this.ZULETZT, this.zuletzt().filter(eintrag => eintrag.id !== item.id));
        window.Popup?.alert?.(`„${item.name}“ gibt es nicht mehr (gelöscht oder im Papierkorb).`, { title: 'Zuletzt geöffnet', type: 'warning' });
    },

    _sperren(kontenZeigen = false) {
        const G = window.GretterManager;
        if (!G?.root) return;
        this.schliessen();
        G.renderAccounts?.();
        const input = G.root.querySelector('.Input-passwort');
        if (input) input.value = '';
        const fehler = G.root.querySelector('[data-gretter-error]');
        if (fehler) fehler.textContent = '';
        G.root.classList.remove('fertig');
        if (kontenZeigen) G.root.querySelector('[data-gretter-menu="accounts"]')?.classList.add('Open');
        window.setTimeout(() => input?.focus({ preventScroll: true }), 350);
    },

    _suchen(apps, text) {
        const t = text.trim().toLocaleLowerCase('de');
        if (!t) return apps;
        return apps.filter(app => `${app.name} ${app.worte}`.toLocaleLowerCase('de').includes(t));
    },

    // ------------------------------------------------------------------ Öffnen / Schließen

    umschalten() {
        this.offen ? this.schliessen() : this.oeffnen();
    },

    oeffnen() {
        if (this.offen) return;
        if (window.Orbit?.aktiv) return; // Orbit hat seinen Kern
        this.offen = true;
        const stil = this.stil();
        const root = this._el('div', `Mn Mn-${stil}`);
        root.dataset.stil = stil;
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-label', 'Menü');
        root.addEventListener('pointerdown', event => { if (event.target === root) this.schliessen(); });
        this.root = root;
        this._auswahl = 0;
        ({ start: () => this._start(root), launcher: () => this._launcher(root), leiste: () => this._leiste(root), faecher: () => this._faecher(root) })[stil]();
        document.body.append(root);
        this._knopf()?.setAttribute('aria-expanded', 'true');
        this._knopf()?.classList.add('Mn-knopf-an');
        requestAnimationFrame(() => root.classList.add('ist-offen'));
        window.setTimeout(() => root.classList.add('ist-bereit'), 500);
        root.querySelector('input')?.focus({ preventScroll: true });
        this._ton('menu-open');
    },

    schliessen(still = false) {
        if (!this.offen) return;
        this.offen = false;
        const root = this.root;
        this.root = null;
        this._knopf()?.setAttribute('aria-expanded', 'false');
        this._knopf()?.classList.remove('Mn-knopf-an');
        if (!still) this._ton('menu-close');
        root.classList.remove('ist-offen');
        root.classList.add('ist-zu');
        window.setTimeout(() => root.remove(), window.Animationen?.ruhig?.() ? 0 : 200);
    },

    _knopf() {
        return document.querySelector('[data-menue-knopf]');
    },

    _starten(app) {
        this.schliessen();
        try { app.los(); } catch (error) { console.error(`[Menü] ${app.name} konnte nicht geöffnet werden:`, error); }
    },

    // ------------------------------------------------------------------ Bausteine

    _el(tag, klasse, text) {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    },

    _img(src, klasse = '') {
        const img = this._el('img', klasse);
        img.src = src;
        img.alt = '';
        img.draggable = false;
        return img;
    },

    // Eigene, feste SVG-Symbole (keine fremden Daten)
    SVG: {
        sperren: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M6 22q-.8 0-1.4-.6T4 20V10q0-.8.6-1.4T6 8h1V6q0-2.1 1.5-3.5T12 1t3.5 1.5T17 6v2h1q.8 0 1.4.6T20 10v10q0 .8-.6 1.4T18 22zm6-5q.8 0 1.4-.6T14 15t-.6-1.4T12 13t-1.4.6T10 15t.6 1.4T12 17M9 8h6V6q0-1.3-.9-2.1T12 3t-2.1.9T9 6z"/></svg>',
        neu: '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/></svg>',
        wechseln: '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" d="M7 7h11l-3-3M17 17H6l3 3"/></svg>',
        play: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M8 5.5v13l10.5-6.5z"/></svg>',
        pause: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>',
        mond: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12.3 22q-4.2 0-7.2-3T2.1 11.8q0-3.6 2.2-6.4T10 2q-.4 2.9.6 5.5t3.3 4.6q2 2 4.5 2.9t5.4.6q-.9 3.4-3.6 5.4T12.3 22"/></svg>',
        farbe: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 22q-2.1 0-3.9-.8t-3.2-2.1-2.1-3.2T2 12q0-2.1.8-3.9t2.2-3.2 3.3-2.1T12.3 2q2 0 3.8.7t3.1 1.9 2.1 2.8.8 3.5q0 2.9-1.8 4.4T16 16.8h-1.9q-.2 0-.3.1t-.1.3q0 .3.4.9t.4 1.3q0 1.3-.7 1.9T12 22m-5.5-9q.6 0 1.1-.4T8 11.5t-.4-1.1-1.1-.4-1.1.4-.4 1.1.4 1.1 1.1.4m3-4q.6 0 1.1-.4t.4-1.1-.4-1.1T9.5 6t-1.1.4T8 7.5t.4 1.1T9.5 9m5 0q.6 0 1.1-.4t.4-1.1-.4-1.1T14.5 6t-1.1.4-.4 1.1.4 1.1 1.1.4m3 4q.6 0 1.1-.4t.4-1.1-.4-1.1-1.1-.4-1.1.4-.4 1.1.4 1.1 1.1.4"/></svg>'
    },

    _svg(name) {
        const span = this._el('span', 'Mn-svg');
        span.innerHTML = this.SVG[name];
        return span;
    },

    _knopfRund(name, titel, klick, text = null) {
        const b = this._el('button', 'Mn-rund');
        b.type = 'button';
        b.title = titel;
        b.setAttribute('aria-label', titel);
        b.append(this._svg(name));
        if (text) b.append(this._el('span', null, text));
        b.addEventListener('click', klick);
        return b;
    },

    _kachel(app) {
        const b = this._el('button', 'Mn-kachel');
        b.type = 'button';
        const blase = this._el('span', `Mn-blase ${app.farbe}`);
        blase.append(this._img(app.icon));
        b.append(blase, this._el('span', 'Mn-kachel-name', app.name));
        b.title = app.info;
        b.addEventListener('click', () => this._starten(app));
        // Rechtsklick: an die Taskleiste anheften oder lösen
        b.addEventListener('contextmenu', event => {
            const T = window.Taskleiste;
            if (!T?.sichtbar?.()) return;
            event.preventDefault();
            const id = T.FENSTER_ID[app.id] || app.id;
            T.anheften(id);
            this._ton('default-select');
            T._tippZeigen(b, window.Sprache?.t?.(T.angeheftet().includes(id) ? 'Angeheftet' : 'Gelöst') || 'Angeheftet');
            window.setTimeout(() => T._tippAus(), 1200);
        });
        return b;
    },

    _dateiKachel(item) {
        const b = this._el('button', 'Mn-kachel');
        b.type = 'button';
        b.title = `${this._typName(item.typ)} · ${this._wann(item.zeit)}`;
        const blase = this._el('span', 'Mn-blase Mn-blase-datei');
        blase.append(this._img(this._dateiIcon(item.typ)));
        b.append(blase, this._el('span', 'Mn-kachel-name', item.name));
        b.addEventListener('click', () => this._dateiOeffnen(item));
        return b;
    },

    _bildUrl(url) {
        return `url("${String(url).replace(/["\\\n\r]/g, '')}")`;
    },

    _dateiZeile(item) {
        const b = this._el('button', 'Mn-zeile');
        b.type = 'button';
        const text = this._el('span', 'Mn-zeile-text');
        text.append(this._el('span', 'Mn-zeile-name', item.name), this._el('small', null, `${this._typName(item.typ)} · ${this._wann(item.zeit)}`));
        b.append(this._img(this._dateiIcon(item.typ), 'Mn-datei'), text);
        b.addEventListener('click', () => this._dateiOeffnen(item));
        return b;
    },

    _suchfeld(platzhalter, beiEingabe, beiEnter) {
        const label = this._el('label', 'Mn-suche');
        const input = this._el('input');
        input.type = 'search';
        input.placeholder = platzhalter;
        input.setAttribute('aria-label', platzhalter);
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.addEventListener('input', () => beiEingabe(input.value));
        input.addEventListener('keydown', event => {
            if (event.key === 'Enter') { event.preventDefault(); beiEnter(input.value); }
        });
        label.append(this._img(this._icon('search')), input);
        return label;
    },

    _ueberKnopf(panel, abstand = 10) {
        // Panel über dem Menü-Knopf ausrichten, ohne aus dem Bildschirm zu ragen
        const knopf = this._knopf()?.getBoundingClientRect();
        const breite = Math.min(panel.offsetWidth || 560, window.innerWidth - 16);
        const links = knopf ? Math.max(8, Math.min(knopf.left, window.innerWidth - breite - 8)) : (window.innerWidth - breite) / 2;
        if (document.documentElement.dataset.taskleiste === 'schiene' && knopf) {     // Leiste links: daneben statt darüber
            panel.style.left = `${Math.max(8, Math.min(knopf.right + 24, window.innerWidth - breite - 8))}px`;
            panel.style.top = '14px';
            return;
        }
        panel.style.left = `${links}px`;
        panel.style.bottom = `${knopf ? window.innerHeight - knopf.top + abstand : 90}px`;
    },

    // ------------------------------------------------------------------ 1 · Startmenü

    _start(root) {
        const panel = this._el('div', 'Mn-panel Mn-glas');
        const apps = this.apps();
        const raster = this._el('div', 'Mn-apps');
        const zuletzt = this._el('div', 'Mn-zuletzt');
        const zuletztTitel = this._el('p', 'Mn-titel', 'Zuletzt geöffnet');
        const zeigen = text => {
            const treffer = this._suchen(apps, text);
            raster.replaceChildren(...treffer.map(app => this._kachel(app)));
            if (!treffer.length) raster.append(this._el('p', 'Mn-leer', 'Keine App gefunden.'));
            const t = text.trim().toLocaleLowerCase('de');
            const dateien = this.zuletzt().filter(item => !t || item.name.toLocaleLowerCase('de').includes(t)).slice(0, 4);
            zuletzt.replaceChildren(...dateien.map(item => this._dateiZeile(item)));
            if (!dateien.length) zuletzt.append(this._el('p', 'Mn-leer', t ? 'Keine Datei gefunden.' : 'Noch nichts geöffnet – Dateien aus „Datein“ landen hier.'));
        };
        const suche = this._suchfeld('Apps und zuletzt geöffnete Dateien suchen …', zeigen, text => {
            const erste = this._suchen(apps, text)[0];
            if (erste) this._starten(erste);
        });
        zeigen('');

        const konto = this._konto();
        const fuss = this._el('div', 'Mn-fuss');
        const kontoKnopf = this._el('button', 'Mn-konto');
        kontoKnopf.type = 'button';
        const kontoText = this._el('span', 'Mn-zeile-text');
        kontoText.append(this._el('span', 'Mn-zeile-name', konto.name), this._el('small', null, 'Konto wechseln'));
        kontoKnopf.append(this._img(konto.bild, 'Mn-pfp'), kontoText);
        kontoKnopf.addEventListener('click', () => this._sperren(true));
        const power = this._el('div', 'Mn-power');
        power.append(
            this._knopfRund('sperren', 'Sperren', () => this._sperren()),
            this._knopfRund('neu', 'Neu laden', () => location.reload())
        );
        fuss.append(kontoKnopf, power);
        panel.append(suche, raster, zuletztTitel, zuletzt, fuss);
        root.append(panel);
        requestAnimationFrame(() => this._ueberKnopf(panel));
        this._ueberKnopf(panel);
    },

    // ------------------------------------------------------------------ 2 · Vollbild-Launcher

    _launcher(root) {
        const apps = this.apps();
        const KATEGORIEN = [['alle', 'Alle'], ['system', 'System'], ['medien', 'Medien'], ['mods', 'Mods'], ['zuletzt', 'Zuletzt']];
        let kategorie = 'alle';
        let text = '';
        const raster = this._el('div', 'Mn-apps');
        const zeigen = () => {
            if (kategorie === 'zuletzt') {
                const t = text.trim().toLocaleLowerCase('de');
                const dateien = this.zuletzt().filter(item => !t || item.name.toLocaleLowerCase('de').includes(t));
                raster.replaceChildren(...dateien.map(item => this._dateiKachel(item)));
                if (!dateien.length) raster.append(this._el('p', 'Mn-leer', 'Noch nichts geöffnet.'));
                return;
            }
            const treffer = this._suchen(apps.filter(app => kategorie === 'alle' || app.art === kategorie), text);
            raster.replaceChildren(...treffer.map((app, i) => {
                const k = this._kachel(app);
                k.style.setProperty('--i', i);
                return k;
            }));
            if (!treffer.length) raster.append(this._el('p', 'Mn-leer', 'Nichts gefunden.'));
        };
        const suche = this._suchfeld('Suchen …', wert => { text = wert; zeigen(); }, () => raster.querySelector('.Mn-kachel')?.click());
        const chips = this._el('div', 'Mn-chips');
        KATEGORIEN.forEach(([id, name]) => {
            const chip = this._el('button', 'Mn-chip', name);
            chip.type = 'button';
            chip.setAttribute('aria-pressed', String(id === kategorie));
            chip.addEventListener('click', () => {
                kategorie = id;
                chips.querySelectorAll('.Mn-chip').forEach(c => c.setAttribute('aria-pressed', String(c === chip)));
                zeigen();
            });
            chips.append(chip);
        });
        zeigen();
        const hinweis = this._el('p', 'Mn-hinweis', 'Tippen zum Suchen · Enter öffnet den ersten Treffer · Esc schließt');
        root.append(suche, chips, raster, hinweis);
    },

    // ------------------------------------------------------------------ 3 · Seitenleiste

    _leiste(root) {
        const panel = this._el('div', 'Mn-panel Mn-glas');
        const konto = this._konto();
        const s = this._statistik();

        const kopf = this._el('div', 'Mn-kopf');
        if (konto.banner && konto.banner !== this.STANDARD_BANNER) kopf.style.backgroundImage = this._bildUrl(konto.banner);
        kopf.append(this._img(konto.bild, 'Mn-pfp'));
        const name = this._el('div', 'Mn-name');
        name.append(this._el('span', null, konto.name));
        if (s) name.append(this._el('small', null, `${this._dauer(s.heute)} heute · ${s.erfolge} / ${s.erfolgeGesamt} Erfolge`));

        const innen = this._el('div', 'Mn-innen');
        // Jetzt läuft
        const lied = this._liedVorn();
        const player = this._el('div', 'Mn-player');
        if (lied) {
            const cover = this._el('span', 'Mn-cover');
            if (lied.fern) window.MusikHelfer.cover(lied.fern).then(c => { if (c) cover.style.backgroundImage = this._bildUrl(c.url); });
            else if (lied.cover) cover.style.backgroundImage = this._bildUrl(lied.cover);
            const text = this._el('div', 'Mn-player-text');
            const balken = this._el('div', 'Mn-fortschritt');
            const fuellung = this._el('i');
            fuellung.style.width = `${Math.round(lied.anteil * 100)}%`;
            balken.append(fuellung);
            text.append(this._el('span', 'Mn-zeile-name', lied.titel), this._el('small', null, lied.kuenstler), balken);
            const knopf = this._knopfRund(lied.pause ? 'play' : 'pause', lied.pause ? 'Abspielen' : 'Pause', () => {
                if (this._liedVorn()?.fern) window.MusikHelfer.umschalten(); else window.Mediaplayer?.togglePlayback?.();
                const jetzt = this._liedVorn();
                knopf.replaceChildren(this._svg(jetzt?.pause ? 'play' : 'pause'));
            });
            player.append(cover, text, knopf);
            cover.addEventListener('click', () => this._starten(this.apps().find(app => app.id === 'mediaplayer')));
        } else {
            player.classList.add('ist-leer');
            const knopf = this._el('button', 'Mn-player-leer');
            knopf.type = 'button';
            knopf.append(this._img(this._icon('music_note_2')), this._el('span', null, 'Gerade läuft nichts – Mediaplayer öffnen'));
            knopf.addEventListener('click', () => this._starten(this.apps().find(app => app.id === 'mediaplayer')));
            player.append(knopf);
        }

        // Schnellschalter
        const schalter = this._el('div', 'Mn-schalter');
        const schalt = (svg, text, an, umschalten) => {
            const b = this._el('button', 'Mn-schalt');
            b.type = 'button';
            b.setAttribute('aria-pressed', String(an()));
            b.append(this._svg(svg), this._el('span', null, text));
            b.addEventListener('click', () => {
                umschalten();
                b.setAttribute('aria-pressed', String(an()));
                this._ton('default-select');
            });
            return b;
        };
        const bn = window.Benachrichtigungen;
        if (bn?.einstellungen) {
            schalter.append(schalt('mond', 'Nicht stören', () => bn.einstellungen().nichtStoeren, () => bn.setEinstellung('nichtStoeren', !bn.einstellungen().nichtStoeren)));
        }
        const ns = window.Nutzerspeicher;
        if (ns?.setMaterialYouEnabled) {
            schalter.append(schalt('farbe', 'Material You', () => Boolean(ns.laden().materialYouEnabled), () => ns.setMaterialYouEnabled(!ns.laden().materialYouEnabled)));
        }

        const liste = this._el('div', 'Mn-liste');
        this.apps().forEach(app => {
            const b = this._el('button', 'Mn-zeile');
            b.type = 'button';
            b.title = app.info;
            b.append(this._img(app.icon, 'Mn-zeile-icon'), this._el('span', null, app.name));
            b.addEventListener('click', () => this._starten(app));
            liste.append(b);
        });
        innen.append(player, schalter, liste);

        const fuss = this._el('div', 'Mn-fuss');
        fuss.append(
            this._knopfRund('sperren', 'Sperren', () => this._sperren(), 'Sperren'),
            this._knopfRund('neu', 'Neu laden', () => location.reload(), 'Neu laden'),
            this._knopfRund('wechseln', 'Konto wechseln', () => this._sperren(true), 'Konto')
        );
        panel.append(kopf, name, innen, fuss);
        root.append(panel);
    },

    // ------------------------------------------------------------------ 4 · Fächer

    _faecher(root) {
        const alle = this.apps();
        let apps = alle;
        const buehne = this._el('div', 'Mn-buehne');
        const mitte = this._el('div', 'Mn-mitte');
        const titel = this._el('b');
        const info = this._el('span');
        mitte.append(titel, info);
        const tipp = this._el('div', 'Mn-tipp', 'Tippen zum Suchen · ← → drehen · Enter öffnen · Esc schließt');
        // unsichtbares Suchfeld: Tippen filtert den Fächer
        const suche = this._el('input', 'Mn-unsichtbar');
        suche.type = 'search';
        suche.setAttribute('aria-label', 'Apps suchen');
        suche.autocomplete = 'off';
        const radius = Math.min(240, window.innerWidth / 2 - 50, window.innerHeight - 230);
        this._auswahl = Math.floor((alle.length - 1) / 2); // in der Mitte anfangen

        const zeichnen = () => {
            buehne.querySelectorAll('.Mn-knoten').forEach(k => k.remove());
            const n = apps.length;
            apps.forEach((app, i) => {
                // Bogen von links nach rechts (höchstens 144°, die Enden bleiben über der Taskleiste); wenige Treffer rücken zur Mitte
                const spanne = n > 1 ? Math.min(Math.PI * 0.8, 0.34 * (n - 1)) : 0;
                const winkel = Math.PI / 2 + spanne / 2 - (n > 1 ? i * spanne / (n - 1) : 0);
                const x = Math.cos(winkel) * radius;
                const y = -Math.sin(winkel) * radius;
                const k = this._el('button', `Mn-knoten ${app.farbe}`);
                k.type = 'button';
                k.setAttribute('aria-label', app.name);
                k.style.setProperty('--x', `${x.toFixed(1)}px`);
                k.style.setProperty('--y', `${y.toFixed(1)}px`);
                k.style.setProperty('--i', i);
                k.append(this._img(app.icon));
                k.addEventListener('pointerenter', () => waehlen(i));
                k.addEventListener('focus', () => waehlen(i));
                k.addEventListener('click', () => this._starten(app));
                buehne.append(k);
            });
            if (!n) {
                titel.textContent = 'Nichts gefunden';
                info.textContent = `„${suche.value}“ passt zu keiner App`;
            }
            waehlen(Math.min(this._auswahl, Math.max(0, n - 1)));
        };
        const waehlen = i => {
            if (!apps.length) return;
            this._auswahl = (i + apps.length) % apps.length;
            buehne.querySelectorAll('.Mn-knoten').forEach((k, j) => k.classList.toggle('ist-gewaehlt', j === this._auswahl));
            const app = apps[this._auswahl];
            titel.textContent = app.name;
            info.textContent = suche.value ? `Suche: ${suche.value}` : app.info;
        };
        suche.addEventListener('input', () => {
            apps = this._suchen(alle, suche.value);
            this._auswahl = 0;
            zeichnen();
        });
        suche.addEventListener('keydown', event => {
            if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') { event.preventDefault(); waehlen(this._auswahl - 1); }
            else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') { event.preventDefault(); waehlen(this._auswahl + 1); }
            else if (event.key === 'Enter' && apps[this._auswahl]) { event.preventDefault(); this._starten(apps[this._auswahl]); }
        });
        buehne.append(this._el('div', 'Mn-ring'), this._el('div', 'Mn-ring2'), mitte, tipp);
        root.append(buehne, suche);

        // Mittelpunkt: über dem Menü-Knopf, aber so, dass der Fächer ganz auf den Bildschirm passt
        const knopf = this._knopf()?.getBoundingClientRect();
        const mx = knopf ? knopf.left + knopf.width / 2 : window.innerWidth / 2;
        buehne.style.left = `${Math.max(radius + 50, Math.min(window.innerWidth - radius - 50, mx))}px`;
        buehne.style.top = `${window.innerHeight - 110}px`;
        buehne.style.setProperty('--r', `${radius}px`);
        zeichnen();
        // Klick auf freie Fläche schließt (die Bühne selbst ist nur ein Punkt)
        root.addEventListener('wheel', event => { event.preventDefault(); waehlen(this._auswahl + Math.sign(event.deltaY || event.deltaX)); }, { passive: false });
    },

    // ------------------------------------------------------------------ Start

    _ton(name) {
        try { window.Sound?.play?.(name); } catch { /* nur Beiwerk */ }
    },

    init() {
        const knopf = this._knopf();
        if (knopf) {
            knopf.setAttribute('role', 'button');
            knopf.setAttribute('aria-haspopup', 'dialog');
            knopf.setAttribute('aria-expanded', 'false');
            knopf.tabIndex = 0;
            knopf.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    this.umschalten();
                }
            });
        }
        document.addEventListener('keydown', event => {
            if (event.key === 'Escape' && this.offen) {
                event.stopPropagation();
                this.schliessen();
            }
        }, true);
        // Neue Fenster, Orbit, Größenänderung und Sperren schließen das Menü
        window.addEventListener('astrie-window-opened', () => this.schliessen(true));
        window.addEventListener('astrie-orbit', () => this.schliessen(true));
        window.addEventListener('resize', () => this.schliessen(true));
        window.addEventListener('astrie-account-changed', () => { this.schliessen(true); this._einstellungZeigen(); });
        document.addEventListener('settings-template-ready', () => this._einstellungBinden());
        this._einstellungBinden();
    }
};

window.Menue = Menue;
window.openMenütaskbar = () => Menue.umschalten();
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Menue.init(), { once: true });
else Menue.init();
