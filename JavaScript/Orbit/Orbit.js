/* Orbit – Desktop-Manager [in-dev / Early Access]
 *
 * Teil 1: Orbit-Leiste unten (Kern · Apps · Glocke/Uhr/Konto) und der Kern (Strg + Leertaste):
 * eine Suche über Apps, Befehle, die eigene Musik, osu! Beatmaps online und das Web.
 * Sternbilder (Arbeitsflächen), Tiling und die Einführungstour kommen später.
 *
 * Auswahl im Gretter („Desktop-Manager“) oder in Einstellungen → Display → Desktop.
 * Gespeichert pro Konto als Einstellung „desktopManager“: 're-ive' (klassisch) | 'orbit'. */
(() => {
    const ICON = name => `/Res/Bild/Icon/Topbar/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`;
    const EICON = name => `/Res/Bild/Icon/EInstellungen/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`;
    const OSU_SUCHE = 'https://osu.direct/api/v2/search';

    /** Apps in der Leiste. fenster = ID im WindowManager, sonst eigenes offen()/umschalten(). */
    const APPS = [
        { id: 'musikplayer', name: 'Mediaplayer', icon: ICON('music_note_2'), worte: 'musik player lieder osu songs audio',
          offen: () => Boolean(document.querySelector('.Mediaplayer-placeholder.Open')), starten: () => window.mediaplayer_user?.() },
        { id: 'datein', name: 'Datein', icon: ICON('folder'), worte: 'dateien files ordner', fenster: 'datein', starten: () => window.openDateinWindow?.() },
        { id: 'browser', name: 'Browser', icon: ICON('globe'), worte: 'internet web surfen', fenster: 'browser', starten: () => window.openBrowser?.() },
        { id: 'einstellungen', name: 'Einstellungen', icon: ICON('settings'), worte: 'settings optionen konfig', fenster: 'einstellungen', // Fenster: Orbit_fenster.js
          starten: () => window.placeholder_setting?.() },
        { id: 'erfolgen', name: 'Erfolge', icon: ICON('trophy'), worte: 'fortschritten achievements trophäen', fenster: 'erfolgen', starten: () => window.openwindow_trophy?.() },
        { id: 'rueckblick', name: 'Rückblick', icon: ICON('rueckblick'), worte: 'jahr statistik hörzeit wrapped story top kiai', fenster: 'rueckblick', starten: () => window.openRueckblick?.() },
        { id: 'sternwarte', name: 'Sternwarte', icon: ICON('sternwarte'), worte: 'sterne himmel sternbilder planeten mond astronomie', fenster: 'sternwarte', starten: () => window.openSternwarte?.() },
        { id: 'modwerkstatt', name: 'Mod-Werkstatt', icon: ICON('modwerkstatt'), worte: 'mods bauen ohne code wenn dann blöcke lua werkstatt', fenster: 'modwerkstatt', starten: () => window.openModwerkstatt?.() },
        { id: 'studio', name: 'Astrie Studio', icon: ICON('studio'), worte: 'studio widgets editor desktop gestalten anpassen uhr wetter kalender bilder',
          offen: () => Boolean(window.StudioEditor?.offen), starten: () => window.openStudio?.() },
        { id: 'klangkasten', name: 'Klangkasten', icon: ICON('klangkasten'), worte: 'beat beats musik drum pads hitsounds sequencer kiai', fenster: 'klangkasten', starten: () => window.openKlangkasten?.() },
        { id: 'lyrics', name: 'Lyrics', icon: ICON('lyrics'), worte: 'liedtext songtext text mitsingen karaoke untertitel musik', fenster: 'lyrics', starten: () => window.openLyrics?.() },
        { id: 'code', name: 'Astrie Code', icon: ICON('code'), worte: 'ide editor programmieren mod lua java c# jetbrains', fenster: 'code', starten: () => window.openCode?.() },
        { id: 'konsole', name: 'Konsole', icon: ICON('konsole'), worte: 'terminal shell kitty bash befehle apk lua', fenster: 'konsole', starten: () => window.openKonsole?.() },
        { id: 'mod-bibliothek', name: 'Modding Bibliothek', icon: ICON('local_library'), worte: 'mods bibliothek', fenster: 'mod-bibliothek', starten: () => window.openModBibliothek?.() },
        { id: 'mod-loader', name: 'Mod Loader', icon: ICON('handyman'), worte: 'mods laden', fenster: 'mod-loader', starten: () => window.openModLoader?.() }
    ];
    const NUR_KERN = [
        { id: 'nutzercenter', name: 'Konto & Profil', icon: ICON('person'), worte: 'nutzercenter account nutzer profil', starten: () => window.placeholder_user?.() },
        { id: 'wallhaven', name: 'Wallhaven Hintergründe', icon: '/Res/Bild/Icon/EInstellungen/Hintergrund formaten/image_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg', worte: 'hintergrund wallpaper suchen',
          starten: () => window.WallhavenManager?.openWallhavenWindow?.() },
        { id: 'changelog', name: 'Änderungsprotokoll', icon: EICON('description'), worte: 'changelog neu version', starten: () => window.open_Changelogmk?.() }
    ];
    const FILTER = [
        { id: 'alles', text: 'Alles' },
        { id: 'apps', text: 'Apps' },
        { id: 'musik', text: 'Musik' },
        { id: 'beatmaps', text: 'Beatmaps' },
        { id: 'befehle', text: 'Befehle' },
        { id: 'web', text: 'Web' }
    ];
    const GRUPPEN = { apps: 'Apps', musik: 'Deine Musik', beatmaps: 'Beatmaps online', befehle: 'Befehle', einstellungen: 'Einstellungen', web: 'Web' };

    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const normal = text => String(text || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss');

    /** Kleine Unscharf-Suche: ganzes Wort > Wortanfang > enthalten > Buchstaben der Reihe nach. 0 = kein Treffer. */
    function punkte(anfrage, ...felder) {
        const q = normal(anfrage).trim();
        if (!q) return 1;
        let best = 0;
        felder.forEach((feld, i) => {
            const t = normal(feld);
            if (!t) return;
            const gewicht = i === 0 ? 1 : 0.6;
            let p = 0;
            if (t === q) p = 100;
            else if (t.startsWith(q)) p = 80;
            else if (new RegExp(`(^|[\\s\\-_.(“"'])${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(t)) p = 65;
            else if (t.includes(q)) p = 45;
            else if (i === 0 && q.length >= 2) {
                // Buchstaben der Reihe nach – aber nur im Titel und nah beieinander („mdpl“ → Mediaplayer).
                let j = 0, start = -1, ende = -1;
                for (let k = 0; k < t.length && j < q.length; k++) {
                    if (t[k] !== q[j]) continue;
                    if (j === 0) start = k;
                    j++;
                    ende = k;
                }
                if (j === q.length && ende - start + 1 <= q.length * 2 + 1) p = 18;
            }
            best = Math.max(best, p * gewicht);
        });
        return best;
    }

    const Orbit = {
        EINSTELLUNG: 'desktopManager',
        MODI: ['re-ive', 'orbit', 'expressive'],       // expressive = Expressive.js
        GRUPPEN,
        aktiv: false,
        leiste: null,
        knoepfe: new Map(),
        kern: null,
        offen: false,
        filter: 'alles',
        auswahl: 0,
        treffer: [],
        musik: null,
        musikLaedt: null,
        coverUrls: [],
        beatmaps: { q: '', sets: [], laedt: false },
        osuTimer: 0,
        osuAbbruch: null,

        // ------------------------------------------------------------------ Modus

        /** Gültiger Desktop-Manager. Zenit gibt es nicht mehr (Dezember 2026): Wer es gewählt hatte, bekommt Expressive. */
        modusPruefen(wert) {
            return wert === 'zenit' ? 'expressive' : this.MODI.includes(wert) ? wert : 're-ive';
        },

        modus() {
            return this.modusPruefen(window.Nutzerspeicher?.getSetting?.(this.EINSTELLUNG, 're-ive'));
        },

        setModus(modus, { speichern = true } = {}) {
            const ziel = this.modusPruefen(modus);
            if (speichern) window.Nutzerspeicher?.setSetting?.(this.EINSTELLUNG, ziel);
            this.anwenden(ziel);
        },

        anwenden(modus = this.modus()) {
            const an = modus === 'orbit';
            document.body.classList.toggle('is-orbit', an);
            if (an && !this.leiste) this._leisteBauen();
            if (this.leiste) this.leiste.hidden = !an;
            if (!an && this.offen) this.kernSchliessen();
            this.aktiv = an;
            this._sbAnwenden?.(an);
            this.beobachter?.disconnect();
            if (an) this.beobachter?.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
            const wm = window.WindowManager;
            if (wm && wm.reservedBottom !== (an ? 84 : 0)) {
                wm.reservedBottom = an ? 84 : 0;
                wm._fitAllWindows?.();
            }
            this._wasserzeichen(an);
            this._einstellungAnzeigen();
            if (an) {
                this._aktualisieren();
                window.dispatchEvent(new CustomEvent('astrie-orbit', { detail: { art: 'an' } }));
                this._tourPruefen?.();
            }
            window.dispatchEvent(new CustomEvent('astrie-desktop-manager', { detail: { modus } }));
        },

        init() {
            window.addEventListener('astrie-session-started', event => {
                const gewaehlt = event.detail?.desktop;
                if (gewaehlt) this.setModus(gewaehlt);
            });
            window.addEventListener('astrie-account-changed', () => this.anwenden());
            ['opened', 'closed', 'minimized', 'restored', 'focused'].forEach(name => {
                window.addEventListener(`astrie-window-${name}`, () => this._aktualisieren());
            });
            // Panels (Mediaplayer, Einstellungen) öffnen sich über die Klasse „Open“ – nur beobachten, solange Orbit an ist.
            this.beobachter = new MutationObserver(eintraege => {
                if (eintraege.some(e => e.target.matches?.('.Mediaplayer-placeholder, .Einstellungen-placeholder'))) this._aktualisieren();
            });
            document.addEventListener('keydown', event => this._taste(event), true);
            document.addEventListener('settings-template-ready', () => this._einstellungBinden());
            this._einstellungBinden();
            this.anwenden();
        },

        // ------------------------------------------------------------------ Wasserzeichen

        _wasserzeichen(an) {
            const box = document.querySelector('.Early-access');
            if (!box) return;
            let zeile = box.querySelector('.Orbit-wasserzeichen');
            if (an && !zeile) {
                zeile = el('div', 'Early-access-text Orbit-wasserzeichen');
                zeile.append(el('p', '', 'Desktop: Orbit [in-dev] – noch in Entwicklung'));
                box.append(zeile);
            }
            if (zeile) zeile.hidden = !an;
        },

        // ------------------------------------------------------------------ Leiste

        _leisteBauen() {
            const leiste = el('nav', 'Orbit-leiste');
            leiste.setAttribute('aria-label', 'Orbit-Leiste');

            const kern = el('button', 'Orbit-kern');
            kern.type = 'button';
            kern.setAttribute('aria-label', 'Kern öffnen (Strg + Leertaste)');
            kern.dataset.tipp = 'Kern · Strg + Leertaste';
            kern.addEventListener('click', () => this.kernUmschalten());

            const apps = el('div', 'Orbit-apps');
            apps.setAttribute('role', 'toolbar');
            APPS.forEach(app => {
                const knopf = el('button', 'Orbit-app');
                knopf.type = 'button';
                knopf.dataset.tipp = app.name;
                knopf.setAttribute('aria-label', app.name);
                const bild = el('img');
                bild.src = app.icon;
                bild.alt = '';
                knopf.append(bild, el('span', 'Orbit-app-punkt'));
                knopf.addEventListener('click', () => this._appKlick(app));
                this.knoepfe.set(app.id, knopf);
                apps.append(knopf);
            });
            // Fenster, die keine feste App sind (z. B. von Mods), erscheinen dahinter.
            this.fremde = el('div', 'Orbit-fremde');
            apps.append(this.fremde);

            const tray = el('div', 'Orbit-tray');
            const glocke = el('button', 'Orbit-tray-knopf Orbit-glocke');
            glocke.type = 'button';
            glocke.dataset.tipp = 'Benachrichtigungen';
            glocke.setAttribute('aria-label', 'Benachrichtigungen');
            const glockeBild = el('img');
            glockeBild.src = ICON('notifications');
            glockeBild.alt = '';
            this.glockeZahl = el('b', 'Orbit-glocke-zahl');
            this.glockeZahl.hidden = true;
            glocke.append(glockeBild, this.glockeZahl);
            glocke.addEventListener('click', () => window.placeholder_notifield?.());

            this.uhr = el('span', 'Orbit-uhr');
            this.uhr.setAttribute('aria-live', 'off');

            const konto = el('button', 'Orbit-konto');
            konto.type = 'button';
            konto.dataset.tipp = 'Konto';
            konto.setAttribute('aria-label', 'Konto & Profil');
            this.kontoBild = el('img');
            this.kontoBild.alt = '';
            konto.append(this.kontoBild);
            konto.addEventListener('click', () => window.placeholder_user?.());

            tray.append(glocke, this.uhr, konto);

            // „in-dev“-Schild: Klick öffnet den Hinweis (mit sehr viel Gelaber) – siehe Orbit_hilfe.js
            const badge = el('button', 'Orbit-indev', 'in-dev');
            badge.type = 'button';
            badge.dataset.tipp = 'Was heißt in-dev?';
            badge.setAttribute('aria-label', 'Orbit ist noch in Entwicklung – mehr erfahren');
            badge.addEventListener('click', () => this.indevUmschalten?.());

            // Sternbilder (Arbeitsflächen) zwischen Kern und Apps – siehe Orbit_sternbilder.js
            const sternbilder = this._sbLeisteBauen?.();
            leiste.append(kern, el('span', 'Orbit-trenner'), ...(sternbilder ? [sternbilder, el('span', 'Orbit-trenner')] : []), apps, el('span', 'Orbit-trenner'), tray, badge);
            document.body.append(leiste);
            this.leiste = leiste;

            this._uhrTick();
            window.setInterval(() => this._uhrTick(), 1000);
            window.addEventListener('astrie-account-changed', () => this._kontoBild());
            this._kontoBild();
        },

        _uhrTick() {
            if (!this.uhr || !this.aktiv) return;
            const jetzt = new Date();
            const text = jetzt.toLocaleTimeString((window.Sprache?.locale || 'de-DE'), { hour: '2-digit', minute: '2-digit' });
            if (this.uhr.textContent !== text) this.uhr.textContent = text;
            this.uhr.title = jetzt.toLocaleDateString((window.Sprache?.locale || 'de-DE'), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
            // Ungelesene Meldungen (die Glocke der Topbar ist in Orbit versteckt).
            const anzahl = window.Benachrichtigungen?.ungelesen?.() || 0;
            const zahl = anzahl > 9 ? '9+' : String(anzahl);
            if (this.glockeZahl.textContent !== zahl) this.glockeZahl.textContent = zahl;
            this.glockeZahl.hidden = anzahl === 0;
        },

        _kontoBild() {
            if (!this.kontoBild) return;
            this.kontoBild.src = document.getElementById('userpfp')?.src || '/Res/Bild/Logo/AddText_07-03-07.27.32.png';
        },

        _appOffen(app) {
            if (app.fenster) {
                const win = window.WindowManager?.windows?.[app.fenster];
                if (!win) return null;
                return win.minimized ? 'klein' : (window.WindowManager._activeId === app.fenster ? 'aktiv' : 'offen');
            }
            return app.offen?.() ? 'aktiv' : null;
        },

        _appKlick(app) {
            const wm = window.WindowManager;
            const zustand = this._appOffen(app);
            if (app.fenster && zustand) {
                if (zustand === 'klein') wm.restoreWindow(app.fenster);
                else if (zustand === 'aktiv') wm.minimizeWindow(app.fenster);
                else wm.focusWindow(app.fenster);
            } else {
                app.starten?.();
            }
            this._aktualisieren();
        },

        _aktualisieren() {
            if (!this.aktiv || !this.leiste || this._geplant) return;
            this._geplant = true;
            requestAnimationFrame(() => {
                this._geplant = false;
                APPS.forEach(app => {
                    const knopf = this.knoepfe.get(app.id);
                    const zustand = this._appOffen(app);
                    knopf.dataset.zustand = zustand || '';
                    knopf.setAttribute('aria-pressed', String(zustand === 'aktiv'));
                });
                this._fremdeFenster();
                const anzahl = window.Benachrichtigungen?.ungelesen?.() || 0;
                this.glockeZahl.textContent = anzahl > 9 ? '9+' : String(anzahl);
                this.glockeZahl.hidden = anzahl === 0;
                this._kontoBild();
            });
        },

        _fremdeFenster() {
            const wm = window.WindowManager;
            const feste = new Set(APPS.map(app => app.fenster).filter(Boolean));
            const offen = Object.values(wm?.windows || {}).filter(win => !feste.has(win.id));
            const vorhanden = new Map([...this.fremde.children].map(knopf => [knopf.dataset.fenster, knopf]));
            offen.forEach(win => {
                let knopf = vorhanden.get(win.id);
                vorhanden.delete(win.id);
                if (!knopf) {
                    knopf = el('button', 'Orbit-app');
                    knopf.type = 'button';
                    knopf.dataset.fenster = win.id;
                    const bild = el('img');
                    bild.alt = '';
                    knopf.append(bild, el('span', 'Orbit-app-punkt'));
                    knopf.addEventListener('click', () => {
                        const w = wm.windows[win.id];
                        if (!w) return;
                        if (w.minimized) wm.restoreWindow(win.id);
                        else if (wm._activeId === win.id) wm.minimizeWindow(win.id);
                        else wm.focusWindow(win.id);
                    });
                    this.fremde.append(knopf);
                }
                knopf.querySelector('img').src = win.icon || ICON('menu');
                knopf.dataset.tipp = win.title || 'Fenster';
                knopf.setAttribute('aria-label', win.title || 'Fenster');
                knopf.dataset.zustand = win.minimized ? 'klein' : (wm._activeId === win.id ? 'aktiv' : 'offen');
            });
            vorhanden.forEach(knopf => knopf.remove());
            this.fremde.hidden = !this.fremde.children.length;
        },

        // ------------------------------------------------------------------ Einstellungen (Display → Desktop)

        _einstellungBinden() {
            const span = document.getElementById('Orbit-schalter');
            const knopf = span?.closest('.Placeholder-btn');
            if (!knopf || knopf.dataset.orbitSchalter) return this._einstellungAnzeigen();
            knopf.dataset.orbitSchalter = 'true';
            knopf.setAttribute('role', 'switch');
            knopf.tabIndex = 0;
            const umschalten = () => {
                this.setModus(this.modus() === 'orbit' ? 're-ive' : 'orbit');
                if (typeof Sound !== 'undefined') Sound.play('default-select');
            };
            knopf.addEventListener('click', umschalten);
            knopf.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    umschalten();
                }
            });
            this._einstellungAnzeigen();
        },

        _einstellungAnzeigen() {
            const span = document.getElementById('Orbit-schalter');
            if (!span) return;
            const orbit = this.modus() === 'orbit';
            span.textContent = { orbit: 'Orbit [in-dev]', expressive: 'Expressive' }[this.modus()] || 'Re-ive! (klassisch)';
            span.closest('.Placeholder-btn')?.setAttribute('aria-checked', String(orbit));
        },

        // ------------------------------------------------------------------ Kern (Strg + Leertaste)

        _gesperrt() {
            const gretter = document.querySelector('.Gretter-ui');
            return Boolean(gretter && !gretter.classList.contains('fertig') && gretter.offsetParent !== null);
        },

        _taste(event) {
            if (!this.aktiv) return;
            if (event.ctrlKey && !event.altKey && !event.metaKey && (event.code === 'Space' || event.key === ' ')) {
                if (this._gesperrt()) return;
                event.preventDefault();
                event.stopPropagation();
                this.kernUmschalten();
                return;
            }
            if (!this.offen) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                this.kernSchliessen();
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                this._waehlen(this.auswahl + (event.key === 'ArrowDown' ? 1 : -1));
            } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && this.treffer[this.auswahl]?.regler && !event.shiftKey
                && this.eingabe.selectionStart === this.eingabe.value.length) {
                // Gewählter Regler: ← → ändern ihn direkt (nur mit dem Cursor am Ende der Eingabe)
                event.preventDefault();
                const t = this.treffer[this.auswahl];
                const v = Math.max(t.regler.min, Math.min(t.regler.max, t.regler.wert() + (event.key === 'ArrowRight' ? 1 : -1) * t.regler.schritt));
                t.regler.setzen(v);
                const zeile = this.liste.querySelector(`#Orbit-treffer-${this.auswahl}`);
                const r = zeile?.querySelector('.Orbit-regler');
                if (r) r.value = String(v);
                const w = zeile?.querySelector('.Orbit-wert');
                if (w) w.textContent = t.regler.text();
            } else if (event.key === 'Enter') {
                event.preventDefault();
                this._ausfuehren(this.treffer[this.auswahl]);
            } else if (event.key === 'Tab') {
                event.preventDefault();
                const i = FILTER.findIndex(f => f.id === this.filter);
                this._filterSetzen(FILTER[(i + (event.shiftKey ? -1 : 1) + FILTER.length) % FILTER.length].id);
            }
        },

        kernUmschalten() {
            this.offen ? this.kernSchliessen() : this.kernOeffnen();
        },

        kernOeffnen(text = '') {
            if (!this.aktiv || this._gesperrt()) return;
            if (!this.kern) this._kernBauen();
            this.offen = true;
            this.kern.hidden = false;
            this.leiste?.classList.add('is-kern-offen');
            requestAnimationFrame(() => this.kern.classList.add('Open'));
            this.eingabe.value = text;
            this._filterSetzen('alles', false);
            this._suchen();
            this.eingabe.focus({ preventScroll: true });
            this._musikLaden();
            if (typeof Sound !== 'undefined') Sound.play('menu-open');
            window.dispatchEvent(new CustomEvent('astrie-orbit', { detail: { art: 'kern-offen' } }));
        },

        kernSchliessen() {
            if (!this.offen) return;
            this.offen = false;
            this.kern.classList.remove('Open');
            window.dispatchEvent(new CustomEvent('astrie-orbit', { detail: { art: 'kern-zu' } }));
            this.leiste?.classList.remove('is-kern-offen');
            window.clearTimeout(this.osuTimer);
            this.osuAbbruch?.abort();
            window.setTimeout(() => {
                if (this.offen) return;
                this.kern.hidden = true;
                this._coverFreigeben();
            }, 180);
            if (typeof Sound !== 'undefined') Sound.play('menu-close');
        },

        _kernBauen() {
            const kern = el('div', 'Orbit-kern-ebene');
            kern.hidden = true;
            const schleier = el('div', 'Orbit-schleier');
            schleier.addEventListener('pointerdown', () => this.kernSchliessen());

            const palette = el('div', 'Orbit-palette');
            palette.setAttribute('role', 'dialog');
            palette.setAttribute('aria-label', 'Kern – Suche');

            const kopf = el('label', 'Orbit-palette-kopf');
            kopf.append(el('span', 'Orbit-kern Orbit-kern-klein'));
            this.eingabe = el('input', 'Orbit-eingabe');
            this.eingabe.type = 'text';
            this.eingabe.placeholder = 'Apps, Musik, Beatmaps, Befehle oder Web …';
            this.eingabe.autocomplete = 'off';
            this.eingabe.spellcheck = false;
            this.eingabe.setAttribute('role', 'combobox');
            this.eingabe.setAttribute('aria-expanded', 'true');
            this.eingabe.setAttribute('aria-controls', 'Orbit-liste');
            this.eingabe.addEventListener('input', () => this._suchen());
            kopf.append(this.eingabe);

            this.chips = el('div', 'Orbit-chips');
            this.chips.setAttribute('role', 'tablist');
            FILTER.forEach(f => {
                const chip = el('button', 'Orbit-chip', f.text);
                chip.type = 'button';
                chip.dataset.filter = f.id;
                chip.setAttribute('role', 'tab');
                chip.addEventListener('click', () => {
                    this._filterSetzen(f.id);
                    this.eingabe.focus({ preventScroll: true });
                });
                this.chips.append(chip);
            });

            this.liste = el('div', 'Orbit-liste');
            this.liste.id = 'Orbit-liste';
            this.liste.setAttribute('role', 'listbox');

            const fuss = el('div', 'Orbit-fuss');
            [['↑↓', 'auswählen'], ['Enter', 'öffnen'], ['Tab', 'Kategorie'], ['Esc', 'schließen']].forEach(([taste, text]) => {
                const teil = el('span');
                teil.append(el('kbd', '', taste), document.createTextNode(` ${text}`));
                fuss.append(teil);
            });
            fuss.append(el('span', 'Orbit-fuss-indev', 'Orbit · Early Access [in-dev]'));

            palette.append(kopf, this.chips, this.liste, fuss);
            kern.append(schleier, palette);
            document.body.append(kern);
            this.kern = kern;
        },

        _filterSetzen(id, neu = true) {
            this.filter = id;
            this.chips?.querySelectorAll('.Orbit-chip').forEach(chip => {
                const an = chip.dataset.filter === id;
                chip.classList.toggle('an', an);
                chip.setAttribute('aria-selected', String(an));
            });
            if (neu) this._suchen();
        },

        // ---------------------------------------------------------- Quellen

        _befehle() {
            const bn = window.Benachrichtigungen;
            const bnWerte = bn?.einstellungen?.() || {};
            const materialYou = Boolean(window.Nutzerspeicher?.getSetting?.('materialYouEnabled', false));
            const audio = window.Mediaplayer?.audio;
            const liste = [
                { titel: 'Orbit-Tour starten', unter: 'Die Einführung noch einmal ansehen', icon: ICON('search'), worte: 'tour hilfe einführung tutorial anleitung', los: () => this.tourStarten?.() },
                { titel: 'Was heißt in-dev?', unter: 'Orbit ist noch in Entwicklung – mit Gelaber', icon: EICON('bug_report'), worte: 'in-dev early access entwicklung beta info yapping über', los: () => this.indevOeffnen?.() },
                { titel: 'Benachrichtigungs-Verlauf öffnen', unter: 'Glocke · alle Meldungen', icon: ICON('notifications'), worte: 'benachrichtigungen verlauf glocke', los: () => window.placeholder_notifield?.() },
                { titel: `Material You ${materialYou ? 'ausschalten' : 'einschalten'}`, unter: 'Farben aus dem Hintergrund', icon: '/Res/Bild/Icon/EInstellungen/Hintergrund formaten/image_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg', worte: 'material you farben theme design',
                  wert: materialYou ? 'an' : 'aus', los: () => window.Nutzerspeicher?.setMaterialYouEnabled?.(!materialYou) },
                { titel: `„Jetzt läuft“-Meldung ${bnWerte.jetztLaeuft ? 'ausschalten' : 'einschalten'}`, unter: 'Benachrichtigung beim Songwechsel', icon: ICON('music_note_2'), worte: 'jetzt läuft now playing meldung',
                  wert: bnWerte.jetztLaeuft ? 'an' : 'aus', los: () => bn?.setEinstellung?.('jetztLaeuft', !bnWerte.jetztLaeuft) },
                { titel: `Zerbrechen beim harten Wurf ${bnWerte.zerbrechen ? 'ausschalten' : 'einschalten'}`, unter: 'Benachrichtigungen zerspringen am Rand', icon: ICON('notifications'), worte: 'zerbrechen scherben werfen glas',
                  wert: bnWerte.zerbrechen ? 'an' : 'aus', los: () => bn?.setEinstellung?.('zerbrechen', !bnWerte.zerbrechen) },
                { titel: 'Zum klassischen Desktop wechseln', unter: 'Re-ive! – Orbit kannst du jederzeit wieder einschalten', icon: EICON('monitor'), worte: 'klassisch desktop manager re-ive orbit aus beenden', los: () => this.setModus('re-ive') },
                { titel: 'Hintergrund ändern', unter: 'Einstellungen → Display → Desktop', icon: ICON('settings'), worte: 'hintergrund wallpaper bild', los: () => {
                    if (!document.querySelector('.Einstellungen-placeholder.Open')) window.placeholder_setting?.();
                    if (!document.querySelector('.Einstellungen-hintergrund-display.Open')) window.User_Wallpapier?.();
                } }
            ];
            if (audio && window.Mediaplayer?.tracks?.length) {
                liste.unshift(
                    { titel: audio.paused ? 'Musik abspielen' : 'Musik pausieren', unter: this._aktuellerTitel(), icon: `/Res/Bild/Icon/Mediaplayer/${audio.paused ? 'play_arrow' : 'pause'}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`, worte: 'play pause musik stop weiter abspielen',
                      los: () => (audio.paused ? audio.play().catch(() => {}) : audio.pause()) },
                    { titel: 'Nächster Titel', unter: 'Mediaplayer', icon: '/Res/Bild/Icon/Mediaplayer/skip_next_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg', worte: 'next weiter skip nächster song', los: () => window.Mediaplayer?.step?.(1) }
                );
            }
            return liste;
        },

        _aktuellerTitel() {
            const mp = window.Mediaplayer;
            const track = mp?.tracks?.[mp.currentIndex];
            return track ? `${track.title} · ${track.artist}` : 'Mediaplayer';
        },

        /** Eigene Musikbibliothek (IndexedDB des Mediaplayers) – nur Titel/Künstler, Blobs bleiben liegen. */
        _musikLaden() {
            if (this.musik || this.musikLaedt) return this.musikLaedt;
            const mp = window.Mediaplayer;
            const ausPlayer = () => (mp?.tracks || []).map(t => ({ id: t.id, title: t.title, artist: t.artist, type: t.type, files: t.files, beatmap: t.beatmap }));
            if (mp?.tracks?.length) {
                this.musik = ausPlayer();
                return Promise.resolve(this.musik);
            }
            this.musikLaedt = (async () => {
                try {
                    await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Mediaplayer.js');
                    const player = window.Mediaplayer;
                    if (!player?.openDB) return [];
                    const db = await player.openDB();
                    const tracks = await new Promise((resolve, reject) => {
                        const anfrage = db.transaction(player.DB_STORE).objectStore(player.DB_STORE).getAll();
                        anfrage.onsuccess = () => resolve(anfrage.result || []);
                        anfrage.onerror = () => reject(anfrage.error);
                    });
                    tracks.sort((a, b) => a.addedAt - b.addedAt);
                    this.musik = tracks.map(t => ({ id: t.id, title: t.title, artist: t.artist, type: t.type, files: t.files, beatmap: t.beatmap }));
                } catch (fehler) {
                    console.warn('[Orbit] Musik für den Kern nicht lesbar:', fehler);
                    this.musik = [];
                } finally {
                    this.musikLaedt = null;
                }
                if (this.offen) this._suchen();
                window.dispatchEvent(new CustomEvent('astrie-kern-nachgeladen', { detail: { art: 'musik' } }));
                return this.musik;
            })();
            return this.musikLaedt;
        },

        _cover(track) {
            const files = track.files || [];
            let cover = null;
            if (track.type === 'osu' && track.beatmap?.backgroundFilename) {
                const name = track.beatmap.backgroundFilename.split('/').pop().toLowerCase();
                cover = files.find(asset => asset.name?.toLowerCase().split('/').pop() === name);
            }
            cover ||= files.find(asset => /\.(png|jpe?g|webp|gif)$/i.test(asset.name || ''));
            if (!(cover?.blob instanceof Blob)) return '';
            const url = URL.createObjectURL(cover.blob);
            this.coverUrls.push(url);
            return url;
        },

        _coverFreigeben() {
            this.coverUrls.forEach(url => URL.revokeObjectURL(url));
            this.coverUrls = [];
        },

        async _abspielen(id) {
            await window.openMusikplayerPanel?.();
            const mp = window.Mediaplayer;
            await mp?.libraryReady;
            const index = mp?.tracks?.findIndex(t => t.id === id) ?? -1;
            if (index >= 0) mp.select(index, true);
        },

        /** osu! Beatmaps online – verzögert, damit nicht bei jedem Buchstaben gefragt wird. */
        _beatmapsPlanen(q) {
            window.clearTimeout(this.osuTimer);
            const text = q.trim();
            if (text.length < 3 || !['alles', 'beatmaps'].includes(this.filter)) return;
            if (this.beatmaps.q === text) return;
            this.osuTimer = window.setTimeout(async () => {
                this.osuAbbruch?.abort();
                const abbruch = new AbortController();
                this.osuAbbruch = abbruch;
                this.beatmaps = { q: text, sets: [], laedt: true };
                this._rendern();
                try {
                    const p = new URLSearchParams({ query: text, amount: '6', mode: '0' });
                    const antwort = await fetch(`${OSU_SUCHE}?${p}`, { signal: abbruch.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
                    if (!antwort.ok) throw new Error(`HTTP ${antwort.status}`);
                    const daten = await antwort.json();
                    const sets = (Array.isArray(daten) ? daten : [])
                        .filter(set => set && Number.isInteger(set.id) && !set.nsfw)
                        .slice(0, 4)
                        .map(set => {
                            const cover = set.covers?.list || set.covers?.card || '';
                            const sterne = (set.beatmaps || []).map(b => Number(b.difficulty_rating) || 0).filter(Boolean);
                            return {
                                id: set.id,
                                titel: String(set.title_unicode || set.title || '').slice(0, 200),
                                kuenstler: String(set.artist_unicode || set.artist || '').slice(0, 200),
                                mapper: String(set.creator || '').slice(0, 60),
                                status: String(set.status || ''),
                                cover: /^https:\/\/assets\.ppy\.sh\//.test(cover) ? cover : '',
                                sterne: sterne.length ? `★ ${Math.min(...sterne).toFixed(1)}–${Math.max(...sterne).toFixed(1)}` : ''
                            };
                        });
                    if (abbruch.signal.aborted) return;
                    this.beatmaps = { q: text, sets, laedt: false };
                } catch (fehler) {
                    if (abbruch.signal.aborted) return;
                    this.beatmaps = { q: text, sets: [], laedt: false, fehler: true };
                }
                if (this.offen) this._suchen({ auswahlBehalten: true });
                window.dispatchEvent(new CustomEvent('astrie-kern-nachgeladen', { detail: { art: 'beatmaps' } }));
            }, 320);
        },

        // ---------------------------------------------------------- Suche

        /** Treffer für eine Anfrage, ohne etwas anzuzeigen (auch für die Touch-Suche, JavaScript/Touch/Touch_material.js). */
        treffer(q, f = 'alles') {
            const { bester, rest } = this._trefferBerechnen(q, f);
            return bester ? [{ ...bester, bester: true }, ...rest] : rest;
        },

        _trefferBerechnen(q, f) {
            const leer = !q.trim();
            const zeige = gruppe => f === 'alles' || f === gruppe;
            const alle = [];

            if (zeige('apps')) {
                [...APPS, ...NUR_KERN].forEach(app => {
                    const p = punkte(q, app.name, app.worte);
                    if (p) alle.push({ gruppe: 'apps', p: p + 5, titel: app.name, unter: this._appOffen(app) ? 'App · geöffnet' : 'App', icon: app.icon, los: () => (APPS.includes(app) ? this._appKlick(app) : app.starten?.()) });
                });
            }
            if (zeige('befehle') && (!leer || f === 'befehle')) {
                this._befehle().forEach(b => {
                    const p = punkte(q, b.titel, b.worte);
                    if (p) alle.push({ gruppe: 'befehle', p, ...b });
                });
                // Jede Einstellung (Orbit_einstellungen.js) – nur die besten, sonst flutet es die Liste
                if (!leer && this._einstellungTreffer) {
                    this._einstellungTreffer()
                        .map(b => ({ ...b, p: punkte(q, b.titel, b.worte) }))
                        .filter(b => b.p >= 25)
                        .sort((a, b) => b.p - a.p)
                        .slice(0, 6)
                        .forEach(b => alle.push({ gruppe: 'einstellungen', ...b }));
                }
            }
            if (zeige('musik') && this.musik && (!leer || f === 'musik')) {
                this._coverFreigeben();
                const musik = this.musik
                    .map(t => ({ t, p: punkte(q, t.title, `${t.artist} ${t.beatmap?.creator || ''} ${t.beatmap?.version || ''}`) }))
                    .filter(x => x.p)
                    .sort((a, b) => b.p - a.p)
                    .slice(0, f === 'musik' ? 30 : 4);
                musik.forEach(({ t, p }) => alle.push({
                    gruppe: 'musik', p: p + 8, titel: t.title, unter: `${t.artist}${t.type === 'osu' ? ' · osu! Beatmap' : ''} · in deiner Bibliothek`,
                    bild: this._cover(t), icon: ICON('music_note_2'), taste: 'Enter ▶ Abspielen', los: () => this._abspielen(t.id)
                }));
            } else if (zeige('musik') && this.musikLaedt && !leer) {
                alle.push({ gruppe: 'musik', p: 1, titel: 'Deine Musik wird geladen …', unter: 'Mediaplayer-Bibliothek', icon: ICON('music_note_2'), inaktiv: true });
            }
            if (zeige('beatmaps') && !leer) {
                const text = q.trim();
                if (this.beatmaps.q === text) {
                    this.beatmaps.sets.forEach((set, i) => alle.push({
                        gruppe: 'beatmaps', p: Math.max(punkte(text, set.titel, `${set.kuenstler} ${set.mapper}`), 30) - i, titel: `${set.kuenstler} – ${set.titel}`, unter: [set.status && set.status[0].toUpperCase() + set.status.slice(1), set.sterne, `Map von ${set.mapper}`].filter(Boolean).join(' · '),
                        bild: set.cover, icon: ICON('music_note_2'), taste: 'Details', los: () => window.openBrowser?.(`astrie://osu/${set.id}`)
                    }));
                    if (this.beatmaps.laedt) alle.push({ gruppe: 'beatmaps', p: 1, titel: 'Suche bei osu.direct …', unter: 'osu! Beatmaps online', icon: ICON('search'), inaktiv: true });
                }
                if (text.length >= 2) alle.push({ gruppe: 'beatmaps', p: 0.5, titel: `Alle Beatmaps zu „${text}“`, unter: 'Im Browser · astrie://osu', icon: ICON('search'), los: () => window.openBrowser?.(`astrie://osu?q=${encodeURIComponent(text)}`) });
            }
            if (zeige('web') && !leer) {
                const text = q.trim();
                alle.push(
                    { gruppe: 'web', p: 0.4, titel: `„${text}“ im Browser suchen`, unter: 'Astrie Browser', icon: ICON('globe'), los: () => window.openBrowser?.(text) },
                    { gruppe: 'web', p: 0.3, titel: `${text} – Wikipedia`, unter: 'Im Lesemodus öffnen', icon: ICON('local_library'), los: () => window.openBrowser?.(`https://de.wikipedia.org/wiki/${encodeURIComponent(text.replace(/\s+/g, '_'))}`) }
                );
            }

            // Bester Treffer zuerst, danach nach Gruppen in fester Reihenfolge.
            const reihenfolge = Object.keys(GRUPPEN);
            let bester = null;
            if (!leer) {
                bester = alle.filter(t => !t.inaktiv && t.gruppe !== 'web').sort((a, b) => b.p - a.p)[0] || null;
                if (bester && bester.p < 40) bester = null;
            }
            const rest = alle.filter(t => t !== bester);
            rest.sort((a, b) => reihenfolge.indexOf(a.gruppe) - reihenfolge.indexOf(b.gruppe) || b.p - a.p);
            return { bester, rest };
        },

        _suchen({ auswahlBehalten = false } = {}) {
            if (!this.kern) return;
            const q = this.eingabe.value;
            const { bester, rest } = this._trefferBerechnen(q, this.filter);
            this._beatmapsPlanen(q);
            const vorher = this.treffer[this.auswahl];
            this.treffer = bester ? [{ ...bester, bester: true }, ...rest] : rest;
            // Nachgeladene Treffer: Auswahl nur halten, wenn schon mit ↑↓ gewählt wurde.
            if (auswahlBehalten && vorher && this.auswahl > 0) {
                const i = this.treffer.findIndex(t => t.titel === vorher.titel && t.gruppe === vorher.gruppe);
                this.auswahl = i >= 0 ? i : 0;
            } else {
                this.auswahl = 0;
            }
            if (this.treffer[this.auswahl]?.inaktiv) this.auswahl = Math.max(0, this.treffer.findIndex(t => !t.inaktiv));
            this._rendern();
        },

        _rendern() {
            if (!this.liste) return;
            const liste = this.liste;
            liste.replaceChildren();
            if (!this.treffer.length) {
                const leer = el('div', 'Orbit-leer');
                leer.textContent = this.eingabe.value.trim() ? 'Nichts gefunden. (｡•́︿•̀｡)' : 'Tippe los – oder wähle oben eine Kategorie.';
                liste.append(leer);
                return;
            }
            let gruppe = null;
            this.treffer.forEach((t, i) => {
                const name = t.bester ? 'Bester Treffer' : GRUPPEN[t.gruppe];
                if (name !== gruppe) {
                    gruppe = name;
                    liste.append(el('h4', 'Orbit-gruppe', name));
                }
                const zeile = el('div', 'Orbit-treffer');
                zeile.setAttribute('role', 'option');
                zeile.id = `Orbit-treffer-${i}`;
                if (t.inaktiv) zeile.classList.add('inaktiv');
                const bild = el('span', 'Orbit-treffer-bild');
                const img = el('img');
                img.alt = '';
                img.loading = 'lazy';
                if (t.bild) {
                    img.src = t.bild;
                    img.className = 'voll';
                    img.addEventListener('error', () => { img.src = t.icon; img.className = ''; }, { once: true });
                } else {
                    img.src = t.icon;
                }
                bild.append(img);
                const text = el('span', 'Orbit-treffer-text');
                text.append(el('b', '', t.titel), el('span', '', t.unter || ''));
                zeile.append(bild, text);
                const wert = t.wert || t.regler ? el('span', `Orbit-wert ${t.wert === 'an' ? 'an' : ''}`, t.regler ? t.regler.text() : t.wert) : null;
                if (t.regler) {
                    // Regler direkt im Kern: ziehen oder ← → (siehe _taste)
                    const r = el('input', 'Orbit-regler');
                    r.type = 'range';
                    r.min = String(t.regler.min);
                    r.max = String(t.regler.max);
                    r.value = String(t.regler.wert());
                    r.tabIndex = -1;
                    r.setAttribute('aria-label', t.titel);
                    r.addEventListener('input', () => {
                        t.regler.setzen(Number(r.value));
                        wert.textContent = t.regler.text();
                    });
                    ['click', 'pointerdown'].forEach(typ => r.addEventListener(typ, event => event.stopPropagation()));
                    zeile.append(r);
                    zeile.classList.add('mit-regler');
                }
                if (wert) zeile.append(wert);
                if (t.taste) zeile.append(el('span', 'Orbit-taste', t.taste));
                zeile.addEventListener('pointermove', () => { if (this.auswahl !== i && !t.inaktiv) this._waehlen(i, false); });
                zeile.addEventListener('click', () => this._ausfuehren(t));
                liste.append(zeile);
            });
            this._waehlen(this.auswahl, true);
        },

        _waehlen(index, scrollen = true) {
            if (!this.treffer.length) return;
            let i = (index + this.treffer.length) % this.treffer.length;
            // inaktive Zeilen überspringen
            for (let n = 0; n < this.treffer.length && this.treffer[i]?.inaktiv; n++) i = (i + (index < this.auswahl ? -1 : 1) + this.treffer.length) % this.treffer.length;
            this.auswahl = i;
            this.liste.querySelectorAll('.Orbit-treffer').forEach(zeile => zeile.classList.toggle('an', zeile.id === `Orbit-treffer-${i}`));
            const zeile = this.liste.querySelector(`#Orbit-treffer-${i}`);
            this.eingabe.setAttribute('aria-activedescendant', zeile?.id || '');
            if (scrollen) zeile?.scrollIntoView({ block: 'nearest' });
        },

        _ausfuehren(treffer) {
            if (!treffer || treffer.inaktiv || !treffer.los) return;
            this.kernSchliessen();
            window.dispatchEvent(new CustomEvent('astrie-orbit', { detail: { art: 'kern', gruppe: treffer.gruppe } }));
            try {
                const ergebnis = treffer.los();
                ergebnis?.catch?.(fehler => console.error('[Orbit] Aktion fehlgeschlagen:', fehler));
            } catch (fehler) {
                console.error('[Orbit] Aktion fehlgeschlagen:', fehler);
            }
            window.setTimeout(() => this._aktualisieren(), 50);
        }
    };

    window.Orbit = Orbit;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Orbit.init(), { once: true });
    else Orbit.init();
})();
