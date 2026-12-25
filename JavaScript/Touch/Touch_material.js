/* Touch-Design „Re-ive! Material“ – weich & vertraut (Mockup: Design 2 der Handy-Entwürfe).
 *
 *   Startseite      Begrüßung, Jetzt läuft (Pille), Fortschritte + Mitteilungen, App-Raster, Suche unten
 *   ↑ hochwischen   alle Apps + Suche (Apps, Musik, Beatmaps, Einstellungen, Web – dieselbe Suche wie der Kern)
 *   ↓ runterziehen  Schnelleinstellungen: Helligkeit, Lautstärke, Schalter, Mitteilungen (seitlich wischen = weg)
 *   Design-Kachel   Auswahl der Touch-Designs (Orbit Touch und Sticker folgen)
 * Farben: Material You, wenn an (aus --material-you-primary), sonst das Lila aus dem Mockup.
 * Texte aus Konten, Musik und Mitteilungen landen nur über textContent im DOM. */
(() => {
    const T = () => window.Touch;
    const ICON = name => `/Res/Bild/Icon/Topbar/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`;
    const EICON = name => `/Res/Bild/Icon/EInstellungen/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`;
    const SVG = {
        suche: 'M9.5 3a6.5 6.5 0 0 1 5.2 10.4l5.3 5.2-1.4 1.4-5.2-5.3A6.5 6.5 0 1 1 9.5 3m0 2a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9',
        play: 'M8 5.1v13.8a1 1 0 0 0 1.5.8l10.7-6.9a1 1 0 0 0 0-1.6L9.5 4.3A1 1 0 0 0 8 5.1',
        pause: 'M6.5 5h3.2v14H6.5zm7.8 0h3.2v14h-3.2z',
        sonne: 'M12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10M11 1h2v3h-2zm0 19h2v3h-2zM1 11h3v2H1zm19 0h3v2h-3zM4.2 2.8l2.1 2.1-1.4 1.4-2.1-2.1zm14.3 14.3 2.1 2.1-1.4 1.4-2.1-2.1zM2.8 19.8l2.1-2.1 1.4 1.4-2.1 2.1zM17.1 5.5l2.1-2.1 1.4 1.4-2.1 2.1z',
        laut: 'M3 9v6h4l5 5V4L7 9zm13.5 3A4.5 4.5 0 0 0 14 8v8a4.5 4.5 0 0 0 2.5-4M14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6',
        wlan: 'M12 20.5 1 9.3a15.6 15.6 0 0 1 22 0z',
        offline: 'M12 20.5 1 9.3a15.6 15.6 0 0 1 22 0zm0-3.3 7.5-7.6a12 12 0 0 0-15 0z',
        mond: 'M12.3 3a8 8 0 0 0 8.7 8.7A9 9 0 1 1 12.3 3',
        auto: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20m0 2v16a8 8 0 0 1 0-16',
        handy: 'M7 1h10a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2m0 4v14h10V5z',
        haken: 'M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z',
        zurueck: 'M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z',
        balken: 'M2 17h3v4H2zm5-4h3v8H7zm5-4h3v12h-3zm5-5h3v17h-3z',
        x: 'M6.4 19 5 17.6l5.6-5.6L5 6.4 6.4 5l5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6z'
    };
    // Die acht Apps der Startseite (Reihenfolge wie im Mockup); alle anderen stehen in der App-Liste
    const START = ['datein', 'browser', 'mediaplayer', 'osu', 'modbibliothek', 'erfolge', 'nutzercenter', 'einstellungen'];
    const KURZ = { datein: 'Dateien', mediaplayer: 'Musik', modbibliothek: 'Mods', einstellungen: 'Einstell.', nutzercenter: 'Konto', modloader: 'Mod Loader' };
    const NUR_DESKTOP = /orbit|in-dev|fenster|sternbild|tiling|klassischen desktop|verlauf öffnen|schnelleinstellungen|zerbrechen|bühne|wurf|desktop-manager/i;
    const ARTEN = { medien: 'Medien & Spaß', system: 'System', mods: 'Mods' };

    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const svg = (name, klasse = '') => {
        const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        s.setAttribute('viewBox', '0 0 24 24');
        s.setAttribute('aria-hidden', 'true');
        if (klasse) s.setAttribute('class', klasse);
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', SVG[name] || name);
        s.append(p);
        return s;
    };
    /** Weißes Symbol als Maske → nimmt die Textfarbe an (passt auf hellen Flächen). */
    const maske = (url, klasse = 'Tm-maske') => {
        const i = el('i', klasse);
        i.style.setProperty('--icon', `url("${String(url).replace(/["\\\n\r]/g, '')}")`);
        i.setAttribute('aria-hidden', 'true');
        return i;
    };
    const knopf = (klasse, label) => {
        const b = el('button', klasse);
        b.type = 'button';
        if (label) b.setAttribute('aria-label', label);
        return b;
    };
    const zeit = sek => {
        if (!Number.isFinite(sek) || sek < 0) return '0:00';
        const s = Math.floor(sek);
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    };
    const ton = name => { if (typeof Sound !== 'undefined' && Sound?.play) Sound.play(name); };

    const Material = {
        root: null,
        schnell: null,
        schublade: null,
        designBlatt: null,
        _timer: 0,
        _akku: null,

        // ------------------------------------------------------------------ An / Aus (von Touch.js)

        an() {
            if (!this.root) this._bauen();
            this.root.hidden = false;
            this._farben();
            this._hgSync();
            this.aktualisieren();
            window.clearInterval(this._timer);
            this._timer = window.setInterval(() => this._takt(), 1000);
            this._akkuLesen();
        },

        aus() {
            window.clearInterval(this._timer);
            this.schnellZu(true);
            this.schubladeZu(true);
            this.designZu(true);
            if (this.root) this.root.hidden = true;
            this.hgVideo?.pause();
            this._dimmer?.remove();
            this._dimmer = null;
        },

        heim() {
            this.schnellZu(true);
            this.schubladeZu(true);
            this.designZu(true);
            this.aktualisieren();
        },

        appOffen(offen) {
            if (!offen) this.aktualisieren();
            // Video-Hintergrund nur abspielen, solange man ihn sieht (Akku)
            if (offen) this.hgVideo?.pause();
            else if (this.hgVideo?.src && document.documentElement.classList.contains('touch-hg')) this.hgVideo.play().catch(() => {});
            if (!offen && !T().heimWarDa) this._heimAnimieren();
        },

        /** Zurück-Taste: erst ein offenes Blatt schließen. */
        zurueck() {
            if (this.designBlatt) { this.designZu(); return true; }
            if (this.schnell?.classList.contains('ist-offen')) { this.schnellZu(); return true; }
            if (this.schublade?.classList.contains('ist-offen')) { this.schubladeZu(); return true; }
            return false;
        },

        // ------------------------------------------------------------------ Farben (Material You)

        _farben() {
            const ns = window.Nutzerspeicher;
            const an = Boolean(ns?.laden?.()?.materialYouEnabled);
            // Wie am Desktop: Material You an → Farben aus dem Hintergrund, sonst die Kontofarbe (wie Orbit).
            const konto = ns?.getAktivesKonto?.()?.farbe || '';
            // In der Android-App gibt die Hülle die Farbe vor, damit alles gleich aussieht (Nativ.js, design)
            const quelle = window.AstrieNativFarbe || (an ? getComputedStyle(document.documentElement).getPropertyValue('--material-you-primary').trim() : '') || konto;
            const root = document.documentElement;
            if (quelle) root.style.setProperty('--tm-quelle', quelle);
            else root.style.removeProperty('--tm-quelle');
            root.classList.toggle('tm-eigene-farbe', Boolean(quelle));
            this._helligkeit();
        },

        // ------------------------------------------------------------------ Hintergrund der Startseite

        /** Desktop-Hintergrund übernehmen: Bild oder Video, dieselbe Quelle wie am Desktop. */
        _hgSync() {
            if (!this.hgBild) return;
            const an = document.documentElement.classList.contains('touch-hg');
            // Läuft eine Beatmap mit Video/Storyboard (Touch_beatmap.js): deren Hintergrundbild statt des Desktops
            const bm = window.TouchBeatmap;
            if (bm?.track) {
                this.hgVideo.pause();
                this.hgVideo.hidden = true;
                this.hgBild.hidden = !bm.bildUrl || bm.verdeckt;
                if (bm.bildUrl && this.hgBild.src !== bm.bildUrl) this.hgBild.src = bm.bildUrl;
                return;
            }
            const bild = document.querySelector('.Desktop-wallpaper');
            const video = document.querySelector('.Desktop-video-wallpaper');
            const istVideo = Boolean(video && video.style.display !== 'none' && (video.currentSrc || video.src));
            if (istVideo) {
                const quelle = video.currentSrc || video.src;
                if (this.hgVideo.src !== quelle) this.hgVideo.src = quelle;
                this.hgVideo.hidden = false;
                this.hgBild.hidden = true;
                if (an && !T().appOffen()) this.hgVideo.play().catch(() => {});
            } else {
                const quelle = bild?.currentSrc || bild?.src || '/Res/Bild/Hintergrund/dylan-taylor-833xr3nsO64-unsplash.jpg';
                if (this.hgBild.src !== quelle) this.hgBild.src = quelle;
                this.hgBild.hidden = false;
                this.hgVideo.hidden = true;
                this.hgVideo.pause();
                this.hgVideo.removeAttribute('src');
            }
            if (!an) this.hgVideo.pause();
        },

        // ------------------------------------------------------------------ Animationen
        // Stärke wie am Desktop (Einstellungen › Display › Animationen): ruhig = keine, normal, verspielt = mit Federn.

        _anim() {
            const root = document.documentElement;
            if (root.classList.contains('anim-ruhig') || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return null;
            return root.classList.contains('anim-verspielt')
                ? { faktor: 1.25, kurve: 'cubic-bezier(.34, 1.45, .5, 1)', versatz: 45 }
                : { faktor: 1, kurve: 'cubic-bezier(.2, .9, .25, 1)', versatz: 30 };
        },

        /** App öffnen: wächst aus dem angetippten Symbol (oder aus der Mitte) heraus. */
        _oeffnenAnimieren(von, vorher = T()._oben()) {
            const a = this._anim();
            if (!a) return;
            const start = performance.now();
            const warten = () => {
                const oben = T()._oben();
                const ziel = oben?.win?.outline || oben?.el;
                const neu = ziel && (ziel !== (vorher?.win?.outline || vorher?.el));
                if (!neu) {
                    if (performance.now() - start < 1500) requestAnimationFrame(warten);
                    return;
                }
                // In den Einstellungen kommen Titel und Zeilen schon einzeln herein (_seiteAnimieren). Beides zusammen ruckelt am Handy doppelt so viel.
                if (ziel.matches('.Einstellungen-placeholder')) return;
                const teile = T().appTeile(oben), r = ziel.getBoundingClientRect();
                const ox = von ? von.left + von.width / 2 : r.left + r.width / 2;
                const oy = von ? von.top + von.height / 2 : r.top + r.height / 2;
                const klein = von ? Math.max(0.12, von.width / Math.max(1, r.width)) : 0.9;
                // Nur transform und opacity: Das bewegt die Grafikkarte allein. Schon transform-origin dazwischen, und jedes Bild rechnet die Seite.
                const starts = teile.map(teil => { const g = teil.getBoundingClientRect(); return `translate(${(ox - g.left - g.width / 2) * (1 - klein)}px, ${(oy - g.top - g.height / 2) * (1 - klein)}px) scale(${klein})`; });
                teile.forEach((teil, i) => teil.animate([
                    { transform: starts[i], opacity: 0 },
                    { opacity: 1, offset: 0.35 },
                    { transform: 'translate(0px, 0px) scale(1)', opacity: 1 }
                ], { duration: 340 * a.faktor, easing: a.kurve }));
            };
            requestAnimationFrame(warten);
        },

        /** Zurück auf der Startseite: alles taucht nacheinander wieder auf. */
        _heimAnimieren() {
            const a = this._anim();
            if (!a || !this.root || this.root.hidden) return;
            const teile = [...this.root.querySelectorAll('.Tm-blick, .Tm-pille, .Tm-k, .Tm-ic, .Tm-suche')];
            teile.forEach((teil, i) => teil.animate([
                { transform: 'translateY(18px) scale(.96)', opacity: 0 },
                { transform: 'none', opacity: 1 }
            ], { duration: 320 * a.faktor, delay: Math.min(i, 12) * a.versatz * 0.5, easing: a.kurve, fill: 'backwards' }));
            this.root.querySelector('.Tm-hg')?.animate([{ transform: 'scale(1.08)' }, { transform: 'none' }], { duration: 420 * a.faktor, easing: 'cubic-bezier(.2, .9, .25, 1)' });
        },

        /** Einstellungen: Bereiche schieben sich rein (vorwärts von rechts, zurück zur Übersicht von links). */
        _seiteAnimieren(id) {
            const a = this._anim();
            // Nur das gerade aktive Design animiert (Orbit Touch baut auf Material auf)
            if (!a || !T().aktiv || T()._designs?.[T().design] !== this) return;
            const seite = document.querySelector('.Einstellungen-placeholder.Open .Os-seite.an');
            if (!seite) return;
            const zurueck = id === 'uebersicht' || T().seiteVonLinks; // nach rechts gewischt (Touch_gesten.js)
            seite.animate([
                { transform: `translateX(${zurueck ? -28 : 28}px)`, opacity: 0 },
                { transform: 'none', opacity: 1 }
            ], { duration: 260 * a.faktor, easing: a.kurve });
        },

        // ------------------------------------------------------------------ Startseite

        _bauen() {
            const root = el('div', 'Tm');
            root.hidden = true;

            const status = el('div', 'Tm-status');
            this.uhr = el('span', 'Tm-uhr');
            const rechts = el('span', 'Tm-status-rechts');
            this.netzIcon = svg('wlan');
            this.akkuText = el('span', 'Tm-akku');
            rechts.append(svg('balken'), this.netzIcon, this.akkuText);
            status.append(this.uhr, rechts);

            const blick = el('div', 'Tm-blick');
            this.gruss = el('b');
            this.datum = el('span');
            blick.append(this.gruss, this.datum);

            // Jetzt läuft
            this.pille = el('div', 'Tm-pille');
            this.pille.setAttribute('role', 'button');
            this.pille.tabIndex = 0;
            this.cover = el('div', 'Tm-cov');
            const ptext = el('div', 'Tm-pille-text');
            this.titel = el('h3');
            this.unter = el('small');
            ptext.append(this.titel, this.unter);
            this.pp = knopf('Tm-pp', 'Abspielen / Pause');
            this.pp.addEventListener('click', event => {
                event.stopPropagation();
                this._abspielenPause();
            });
            this.pille.append(this.cover, ptext, this.pp);
            this.pille.addEventListener('click', () => this._appStarten({ ...this._app('mediaplayer'), los: () => window.openMusikSpieler?.() }, this.cover));

            // Zwei Kacheln
            const kacheln = el('div', 'Tm-kacheln');
            this.kErfolge = el('button', 'Tm-k');
            this.kErfolge.type = 'button';
            this.kErfolge.addEventListener('click', () => this._appStarten(this._app('erfolge'), this.kErfolge));
            this.kMeldung = el('button', 'Tm-k tert');
            this.kMeldung.type = 'button';
            this.kMeldung.addEventListener('click', () => this.schnellAuf());
            kacheln.append(this.kErfolge, this.kMeldung);

            this.raster = el('div', 'Tm-raster');

            const luft = el('div', 'Tm-luft');

            this.suche = el('div', 'Tm-suche');
            this.suche.setAttribute('role', 'button');
            this.suche.tabIndex = 0;
            this.suche.append(svg('suche'), el('span', 'Tm-suche-text', 'Apps, Beatmaps, Dateien'));
            this.avatar = el('button', 'Tm-av');
            this.avatar.type = 'button';
            this.avatar.setAttribute('aria-label', 'Konto');
            this.avatar.addEventListener('click', event => {
                event.stopPropagation();
                this._appStarten(this._app('nutzercenter'), this.avatar);
            });
            this.suche.append(this.avatar);
            this.suche.addEventListener('click', () => this.schubladeAuf({ suchen: true }));
            this.suche.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.schubladeAuf({ suchen: true }); }
            });

            const inhalt = el('div', 'Tm-inhalt');
            // Astrie Studio: frei gestaltete Widgets (Studio.js füllt die Fläche, lange drücken = bearbeiten)
            const studio = el('div', 'As-handy-platz');
            studio.hidden = true;
            inhalt.append(blick, this.pille, kacheln, studio, this.raster, luft, this.suche);
            // Hintergrund (Bild oder Video) – derselbe wie am Desktop, mit Schleier für lesbaren Text
            const hg = el('div', 'Tm-hg');
            this.hgBild = el('img');
            this.hgBild.alt = '';
            this.hgBild.decoding = 'async';
            this.hgVideo = el('video');
            Object.assign(this.hgVideo, { muted: true, loop: true, playsInline: true, autoplay: true });
            this.hgVideo.setAttribute('muted', '');
            this.hgVideo.setAttribute('playsinline', '');
            hg.append(this.hgBild, this.hgVideo);
            root.append(hg, status, inhalt, el('div', 'Tm-griff'));

            // ↓ von oben ziehen = Schnelleinstellungen, ↑ = alle Apps
            const nichtAufKnoepfen = event => Boolean(event.target.closest('.Tm-pp, .Tm-av'));
            T().wischen(root, {
                richtung: 'runter', schwelle: 90, abbrechen: nichtAufKnoepfen,
                beiStart: () => this._schnellBauen(),
                beiZug: weg => this._schnellZiehen(weg),
                beiEnde: geschafft => (geschafft ? this.schnellAuf() : this.schnellZu(true))
            });
            T().wischen(root, {
                richtung: 'hoch', schwelle: 90, abbrechen: nichtAufKnoepfen,
                beiStart: () => this._schubladeBauen(),
                beiZug: weg => this._schubladeZiehen(weg),
                beiEnde: geschafft => (geschafft ? this.schubladeAuf() : this.schubladeZu(true))
            });

            document.body.append(root);
            this.root = root;

            window.addEventListener('astrie-material-you', () => window.setTimeout(() => this._farben(), 60));
            ['astrie-kontofarbe', 'astrie-account-changed', 'astrie-material-you-palette'].forEach(typ => window.addEventListener(typ, () => this._farben()));
            window.addEventListener('astrie-background-changed', () => window.setTimeout(() => { this._farben(); this._hgSync(); }, 400));
            window.addEventListener('astrie-touch-hintergrund', () => this._hgSync());
            document.addEventListener('astrie-einstellungen-seite', event => this._seiteAnimieren(event.detail?.id));
            window.addEventListener('astrie-account-changed', () => this.aktualisieren());
            window.addEventListener('online', () => this._takt());
            window.addEventListener('offline', () => this._takt());
        },

        _app(id) {
            return this._apps().find(app => app.id === id);
        },

        /** Apps aus dem Menü (wie TV-Modus) plus osu! als eigene App. */
        _apps() {
            const apps = (window.Menue?.apps?.() || []).filter(app => app.id !== 'debug');
            const osu = { id: 'osu', name: 'osu!', icon: '/Res/Bild/Icon/Window/file_osu.svg', art: 'medien', farbig: true, info: 'Beatmaps finden und spielen', los: () => window.openBrowser?.('astrie://osu') };
            const i = apps.findIndex(app => app.id === 'mediaplayer');
            apps.splice(i + 1, 0, osu);
            return [...apps, ...this._modApps()];
        },

        /** Verknüpfungen von Mods (astrie.desktop.verknuepfung) als Apps: App-Liste, Suche, Sticker-Kacheln.
         *  Antippen schickt der Mod „desktop.verknuepfung“ – was passiert, entscheidet die Mod. */
        _modApps() {
            const mods = window.AstrieMods;
            return (mods?.alleVerknuepfungen?.() || []).map(v => ({
                id: `mod:${v.modId}:${v.id}`,
                name: v.name,
                icon: v.bild || '',
                bild: v.bild || '',
                farbe: v.farbe || '',
                art: 'mods',
                modApp: true,
                mod: v.mod,
                info: v.beschreibung || `Von „${v.mod}“`,
                worte: `${v.name} ${v.mod} ${v.beschreibung || ''} mod`,
                los: () => {
                    if (!mods.verknuepfungOeffnen(v.modId, v.id)) {
                        window.Popup?.toast?.(`„${v.mod}“ reagiert gerade nicht.`, { title: v.name, type: 'warning' });
                    }
                }
            }));
        },

        /** Symbol einer App: Mods bringen ein eigenes Bild (oder bekommen ihren Anfangsbuchstaben). */
        _symbolFuer(app, rund) {
            if (app.modApp) {
                rund.classList.add('mod');
                if (app.farbe) rund.style.setProperty('--mod-farbe', app.farbe);
                if (app.bild) {
                    const img = el('img');
                    img.src = app.bild;
                    img.alt = '';
                    img.draggable = false;
                    img.addEventListener('error', () => img.replaceWith(el('b', 'Tm-mod-buchstabe', (app.name.trim()[0] || '?').toUpperCase())), { once: true });
                    rund.append(img);
                } else {
                    rund.append(el('b', 'Tm-mod-buchstabe', (app.name.trim()[0] || '?').toUpperCase()));
                }
            } else if (app.farbig) {
                const img = el('img');
                img.src = app.icon;
                img.alt = '';
                rund.append(img);
            } else {
                rund.append(maske(app.icon));
            }
            return rund;
        },

        /** Widget einer Mod (astrie.widget.zeigen) im Look des Designs. Nur Text – nie HTML der Mod. */
        _modWidget(w) {
            const karte = el('section', 'Tm-mw');
            if (w.farbe) karte.style.setProperty('--mw', w.farbe);
            karte.setAttribute('aria-label', `Widget von ${w.mod}: ${w.titel}`);
            const kopf = el('div', 'Tm-mw-kopf');
            if (w.bild) {
                const img = el('img');
                img.src = w.bild;
                img.alt = '';
                kopf.append(img);
            }
            kopf.append(el('b', null, w.titel), el('em', null, w.mod || 'Mod'));
            karte.append(kopf);
            if (w.zahl) {
                const zahl = el('div', 'Tm-mw-zahl');
                zahl.append(el('b', null, String(w.zahl)));
                if (w.einheit) zahl.append(el('span', null, w.einheit));
                karte.append(zahl);
            }
            if (w.untertitel) karte.append(el('p', 'Tm-mw-unter', w.untertitel));
            (w.zeilen || []).forEach(z => {
                const zeile = el('div', 'Tm-mw-zeile');
                zeile.append(el('span', null, z.text), el('b', null, z.wert));
                karte.append(zeile);
            });
            if (w.fortschritt != null) {
                const balken = el('div', 'Tm-mw-balken');
                const fuell = el('i');
                fuell.style.transform = `scaleX(${w.fortschritt})`;
                balken.append(fuell);
                karte.append(balken);
            }
            if (w.knoepfe?.length) {
                const reihe = el('div', 'Tm-mw-knoepfe');
                w.knoepfe.forEach(k => {
                    const b = knopf('Tm-mw-knopf');
                    b.textContent = k.text;
                    b.addEventListener('click', () => {
                        const ok = window.AstrieMods?.widgetKnopf?.(w.modId, w.schluessel, k.id);
                        ton(ok ? 'default-select' : 'noclick-select');
                    });
                    reihe.append(b);
                });
                karte.append(reihe);
            }
            return karte;
        },

        _modWidgets() {
            return window.AstrieMods?.alleWidgets?.() || [];
        },

        _appStarten(app, von = null) {
            if (!app) return;
            const startRect = von?.getBoundingClientRect?.() || null;
            this.schubladeZu(true);
            this.schnellZu(true);
            ton('default-select');
            // Wie am Handy: immer nur eine App vorn, die anderen laufen im Hintergrund weiter
            if (T().appOffen()) T().heim();
            const vorher = T()._oben();         // vor dem Start: Die Einstellungen sind sofort offen
            try {
                const r = app.los?.();
                r?.catch?.(fehler => console.error('[Touch] App startet nicht:', fehler));
            } catch (fehler) {
                console.error('[Touch] App startet nicht:', fehler);
            }
            // Mod-Apps öffnen kein Fenster (die Mod reagiert selbst) – nichts merken, nichts animieren
            if (app.modApp) return;
            window.Menue?.zuletztMerken?.({ id: app.id, name: app.name }, 'app');
            this._oeffnenAnimieren(startRect, vorher);
        },

        /** Symbole nur neu bauen, wenn sich etwas geändert hat. Sonst malt das Handy sie nach jeder App neu. */
        _symboleSetzen(raster, apps) {
            const stand = JSON.stringify(apps.map(app => ({ ...app, info: '' })));
            if (raster._stand === stand && raster.children.length === apps.length) return;
            raster._stand = stand;
            raster.replaceChildren(...apps.map(app => this._appIcon(app)));
        },

        _appIcon(app, klasse = 'Tm-ic') {
            const b = el('button', klasse);
            b.type = 'button';
            const rund = this._symbolFuer(app, el('span', 'Tm-ic-bild'));
            b.append(rund, el('span', 'Tm-ic-name', KURZ[app.id] || app.name));
            b.addEventListener('click', () => this._appStarten(this._apps().find(x => x.id === app.id) || app, b.querySelector('.Tm-ic-bild') || b));
            return b;
        },

        aktualisieren() {
            if (!this.root || this.root.hidden) return;
            window.Studio?._handyZeichnen?.();
            // App-Raster
            const apps = this._apps();
            this._symboleSetzen(this.raster, START.map(id => apps.find(app => app.id === id)).filter(Boolean));

            // Fortschritte
            const snap = window.UserStatus?.snapshot?.();
            const frei = snap?.unlockedCount || 0;
            const gesamt = snap?.totalCount || 0;
            this.kErfolge.replaceChildren(el('small', null, 'Fortschritte'), el('b', null, String(frei)), el('small', null, gesamt ? `von ${gesamt}` : 'noch keine'));
            const ring = el('span', 'Tm-ring');
            ring.style.setProperty('--anteil', `${gesamt ? Math.round(frei / gesamt * 100) : 0}%`);
            this.kErfolge.append(ring);

            // Mitteilungen
            const bn = window.Benachrichtigungen;
            const neu = bn?.ungelesen?.() || 0;
            const letzte = bn?.verlauf?.[0];
            this.kMeldung.replaceChildren(
                el('small', null, 'Mitteilungen'),
                el('b', null, neu ? `${neu} neu` : 'Alles gelesen'),
                el('small', 'Tm-k-zeile', letzte ? letzte.titel : 'Nichts Neues')
            );

            // Konto
            const konto = window.Menue?._konto?.() || { name: 'Gast!', bild: '' };
            const bild = el('img');
            bild.alt = '';
            bild.src = konto.bild || '/Res/Bild/Logo/AddText_07-03-07.27.32.png';
            this.avatar.replaceChildren(bild);
            this._takt();
        },

        /** Jede Sekunde: Uhr, Netz, Akku und Jetzt läuft. */
        _takt() {
            if (!this.root || this.root.hidden || document.hidden) return;
            const jetzt = new Date();
            const hm = jetzt.toLocaleTimeString((window.Sprache?.locale || 'de-DE'), { hour: '2-digit', minute: '2-digit' });
            if (this.uhr.textContent !== hm) this.uhr.textContent = hm;
            const h = jetzt.getHours();
            const gruss = h < 5 ? 'Gute Nacht!' : h < 11 ? 'Guten Morgen!' : h < 18 ? 'Hallo!' : h < 22 ? 'Guten Abend!' : 'Gute Nacht!';
            if (this.gruss.textContent !== gruss) this.gruss.textContent = gruss;
            const tag = jetzt.toLocaleDateString((window.Sprache?.locale || 'de-DE'), { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\.$/, '');
            const neu = window.Benachrichtigungen?.ungelesen?.() || 0;
            const konto = window.Menue?._konto?.()?.name || 'Gast!';
            const datum = `${tag} · ${neu ? (neu === 1 ? '1 neue Mitteilung' : `${neu} neue Mitteilungen`) : (konto === 'Gast!' && window.Sprache ? Sprache.t(konto) : konto)}`;
            if (this.datum.textContent !== datum) this.datum.textContent = datum;

            const online = navigator.onLine !== false;
            if (this.netzIcon.classList.contains('aus') === online) {
                this.netzIcon.querySelector('path').setAttribute('d', SVG[online ? 'wlan' : 'offline']);
                this.netzIcon.classList.toggle('aus', !online);
            }
            const akku = this._akku ? `${Math.round(this._akku.level * 100)} %` : '';
            if (this.akkuText.textContent !== akku) this.akkuText.textContent = akku;

            this._jetztLaeuft();
            if (this.schnell?.classList.contains('ist-offen')) this._schnellTakt();
        },

        _jetztLaeuft() {
            const lied = window.Menue?._lied?.();
            this.pille.classList.toggle('leer', !lied);
            if (!lied) {
                if (this.titel.textContent !== 'Nichts läuft') {
                    this.titel.textContent = 'Nichts läuft';
                    this.unter.textContent = 'Tippen für den Mediaplayer';
                    this.cover.style.removeProperty('background-image');
                    this.pp.replaceChildren(svg('play'));
                }
                return;
            }
            const audio = window.Mediaplayer?.audio;
            if (this.titel.textContent !== lied.titel) this.titel.textContent = lied.titel;
            const unter = `${lied.kuenstler} · ${zeit(audio?.currentTime)} / ${zeit(audio?.duration)}`;
            if (this.unter.textContent !== unter) this.unter.textContent = unter;
            const cover = lied.cover ? `url("${String(lied.cover).replace(/["\\\n\r]/g, '')}")` : '';
            if (this._coverWert !== cover) {
                this._coverWert = cover;
                if (cover) this.cover.style.backgroundImage = cover;
                else this.cover.style.removeProperty('background-image');
            }
            const symbol = lied.pause ? 'play' : 'pause';
            if (this.pp.dataset.symbol !== symbol) {
                this.pp.dataset.symbol = symbol;
                this.pp.replaceChildren(svg(symbol));
            }
            this.pille.style.setProperty('--anteil', `${Math.round((lied.anteil || 0) * 1000) / 10}%`);
        },

        async _abspielenPause() {
            const mp = window.Mediaplayer;
            if (mp?.tracks?.[mp.currentIndex] && mp.togglePlayback) mp.togglePlayback();
            else this._appStarten(this._app('mediaplayer'));
            window.setTimeout(() => this._jetztLaeuft(), 80);
        },

        async _akkuLesen() {
            if (this._akku || !navigator.getBattery) return;
            try {
                this._akku = await navigator.getBattery();
                this._akku.addEventListener('levelchange', () => this._takt());
                this._akku.addEventListener('chargingchange', () => this._takt());
            } catch {}
        },

        // ------------------------------------------------------------------ Schnelleinstellungen

        _schnellBauen() {
            if (this.schnell) return this.schnell;
            const huelle = el('div', 'Tm-schnell');
            const schatten = el('div', 'Tm-schatten');
            schatten.addEventListener('click', () => this.schnellZu());
            const blatt = el('div', 'Tm-blatt');
            blatt.setAttribute('role', 'dialog');
            blatt.setAttribute('aria-label', 'Schnelleinstellungen');

            const status = el('div', 'Tm-status Tm-blatt-status');
            this.qsUhr = el('span', 'Tm-uhr');
            const sRechts = el('span', 'Tm-status-rechts');
            this.qsAkku = el('span', 'Tm-akku');
            sRechts.append(svg('balken'), svg('wlan'), this.qsAkku);
            status.append(this.qsUhr, sRechts);

            const kopf = el('div', 'Tm-kopf');
            const links = el('div');
            this.qsDatum = el('b');
            this.qsUnter = el('span');
            links.append(this.qsDatum, this.qsUnter);
            const zahn = knopf('Tm-zahn', 'Einstellungen');
            zahn.append(maske(ICON('settings')));
            zahn.addEventListener('click', () => this._appStarten(this._app('einstellungen')));
            kopf.append(links, zahn);

            this.reglerHell = this._regler(SVG.sonne, 'Helligkeit', () => this._hellWert(), wert => this._hellSetzen(wert), 20);
            this.reglerLaut = this._regler(SVG.laut, 'Lautstärke', () => window.Nutzerspeicher?.audioSetting?.('musicVolume') ?? 100, wert => this._lautSetzen(wert), 0);

            this.qsKacheln = el('div', 'Tm-qs');

            const mitt = el('div', 'Tm-mitt');
            const alle = knopf('Tm-alle', null);
            alle.textContent = 'Alle löschen';
            alle.addEventListener('click', () => {
                const bn = window.Benachrichtigungen;
                [...(bn?.verlauf || [])].forEach(e => bn.loeschen(e.id));
                this._mitteilungen();
                this.aktualisieren();
            });
            mitt.append(el('span', null, 'Mitteilungen'), alle);
            this.qsListe = el('div', 'Tm-mitteilungen');

            const griff = el('div', 'Tm-blatt-griff');
            griff.append(el('i'));
            blatt.append(status, kopf, this.reglerHell, this.reglerLaut, this.qsKacheln, mitt, this.qsListe, griff);

            // Blatt nach oben wischen = zu (nicht in der Mitteilungsliste, die scrollt)
            T().wischen(blatt, {
                richtung: 'hoch', schwelle: 70,
                abbrechen: event => Boolean(event.target.closest('.Tm-regler, .Tm-not')) || (event.target.closest('.Tm-mitteilungen') && this.qsListe.scrollHeight > this.qsListe.clientHeight),
                beiZug: weg => { blatt.style.transition = 'none'; blatt.style.transform = `translateY(${-weg}px)`; },
                beiEnde: geschafft => {
                    blatt.style.removeProperty('transition');
                    blatt.style.removeProperty('transform');
                    if (geschafft) this.schnellZu();
                }
            });

            huelle.append(schatten, el('div', 'Tm-unten-hinweis', 'Hochwischen zum Schließen'), blatt);
            document.body.append(huelle);
            this.schnell = huelle;
            this.blatt = blatt;
            this._schnellFuellen();
            return huelle;
        },

        _schnellZiehen(weg) {
            const huelle = this._schnellBauen();
            const hoehe = this.blatt.offsetHeight || 600;
            huelle.classList.add('zieht');
            this.blatt.style.transform = `translateY(${Math.min(0, weg - hoehe)}px)`;
            huelle.style.setProperty('--schatten', String(Math.min(1, weg / hoehe)));
        },

        schnellAuf() {
            const huelle = this._schnellBauen();
            this._schnellFuellen();
            huelle.hidden = false;
            huelle.classList.remove('zieht');
            this.blatt.style.removeProperty('transform');
            huelle.style.removeProperty('--schatten');
            void huelle.offsetWidth;
            huelle.classList.add('ist-offen');
            T().zurueckVormerken();
            if (!this._qsTon) ton('menu-open');
            this._qsTon = true;
        },

        schnellZu(still = false) {
            const huelle = this.schnell;
            this._qsTon = false;
            if (!huelle) return;
            const warOffen = huelle.classList.contains('ist-offen') || huelle.classList.contains('zieht');
            huelle.classList.remove('ist-offen', 'zieht');
            this.blatt.style.removeProperty('transform');
            huelle.style.removeProperty('--schatten');
            if (warOffen && !still) ton('menu-close');
            this.aktualisieren();
        },

        _schnellFuellen() {
            this._schnellTakt();
            this._qsKachelnBauen();
            this._mitteilungen();
            this.reglerHell._zeigen();
            this.reglerLaut._zeigen();
        },

        _schnellTakt() {
            const jetzt = new Date();
            const tag = jetzt.toLocaleDateString((window.Sprache?.locale || 'de-DE'), { weekday: 'short', day: 'numeric', month: 'short' }).replace(/\.$/, '');
            if (this.qsDatum.textContent !== tag) this.qsDatum.textContent = tag;
            this.qsUhr.textContent = this.uhr?.textContent || '';
            this.qsAkku.textContent = this.akkuText?.textContent || '';
            let unter;
            if (this._akku) {
                const prozent = Math.round(this._akku.level * 100);
                const rest = this._akku.charging ? this._akku.chargingTime : this._akku.dischargingTime;
                const std = Number.isFinite(rest) && rest > 0 && rest < 72 * 3600 ? Math.round(rest / 3600) : null; // manche Handys melden Fantasiewerte (4796 Std.)
                unter = `Akku ${prozent} %${this._akku.charging ? ' · lädt' : ''}${std ? ` · ~${std} Std.` : ''}`;
            } else {
                unter = `${window.Menue?._konto?.()?.name || 'Gast!'} · AstrieOS`;
            }
            // Woher AstrieOS kommt (das Early-access-Wasserzeichen ist im Touch-Modus ausgeblendet)
            const server = window.AstrieHosting?.info?.kurz;
            if (server) unter += ` · Server: ${server}`;
            if (this.qsUnter.textContent !== unter) this.qsUnter.textContent = unter;
        },

        /** Großer Material-Regler: ganze Fläche ziehen, Füllung = Wert. */
        _regler(pfad, name, lesen, setzen, min) {
            const r = el('div', 'Tm-regler');
            r.setAttribute('role', 'slider');
            r.setAttribute('aria-label', name);
            r.setAttribute('aria-valuemin', String(min));
            r.setAttribute('aria-valuemax', '100');
            r.tabIndex = 0;
            const fuell = el('div', 'Tm-regler-fuell');
            const text = el('span', 'Tm-regler-text');
            text.append(svg(pfad), el('span', null, name));
            const kopie = text.cloneNode(true);
            fuell.setAttribute('aria-hidden', 'true');
            fuell.append(kopie);
            r.append(text, fuell);
            r._zeigen = () => {
                const wert = Math.round(lesen());
                r.style.setProperty('--w', `${Math.max(min, wert)}%`);
                r.setAttribute('aria-valuenow', String(wert));
            };
            const ausZeiger = event => {
                const rect = r.getBoundingClientRect();
                const wert = Math.round(Math.max(min, Math.min(100, (event.clientX - rect.left) / rect.width * 100)));
                setzen(wert);
                r._zeigen();
            };
            r.addEventListener('pointerdown', event => {
                event.stopPropagation();
                r.setPointerCapture(event.pointerId);
                r.classList.add('zieht');
                ausZeiger(event);
            });
            r.addEventListener('pointermove', event => { if (r.hasPointerCapture(event.pointerId)) ausZeiger(event); });
            const los = event => { r.classList.remove('zieht'); try { r.releasePointerCapture(event.pointerId); } catch {} };
            r.addEventListener('pointerup', los);
            r.addEventListener('pointercancel', los);
            r.addEventListener('keydown', event => {
                const schritt = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[event.key];
                if (!schritt) return;
                event.preventDefault();
                setzen(Math.max(min, Math.min(100, Math.round(lesen()) + schritt)));
                r._zeigen();
            });
            return r;
        },

        _hellWert() {
            const wert = Number(window.Nutzerspeicher?.getSetting?.('touchHelligkeit', 100));
            return Number.isFinite(wert) ? Math.max(20, Math.min(100, wert)) : 100;
        },

        _hellSetzen(wert) {
            window.Nutzerspeicher?.setSetting?.('touchHelligkeit', wert);
            this._helligkeit();
        },

        /** Webseiten dürfen die echte Helligkeit nicht ändern – darum ein Schleier über allem. */
        _helligkeit() {
            const dunkel = (100 - this._hellWert()) / 100 * 0.75;
            if (dunkel <= 0.001) {
                this._dimmer?.remove();
                this._dimmer = null;
                return;
            }
            if (!this._dimmer) {
                this._dimmer = el('div', 'Touch-dimmer');
                this._dimmer.setAttribute('aria-hidden', 'true');
                document.body.append(this._dimmer);
            }
            this._dimmer.style.opacity = dunkel.toFixed(3);
        },

        _lautSetzen(wert) {
            if (window.TVModus?._lautSetzen) return window.TVModus._lautSetzen(wert);
            window.Nutzerspeicher?.setSetting?.('musicVolume', wert);
            window.Mediaplayer?.updateVolume?.();
        },

        _qsKachelnBauen() {
            const ns = window.Nutzerspeicher;
            const bn = window.Benachrichtigungen;
            const kachel = (icon, name, unter, an, klick) => {
                const b = el('button', `Tm-q${an ? ' an' : ''}`);
                b.type = 'button';
                b.setAttribute('aria-pressed', String(Boolean(an)));
                const i = el('i', 'Tm-q-icon');
                i.append(typeof icon === 'string' && icon.startsWith('/') ? maske(icon) : svg(icon));
                const text = el('span', 'Tm-q-text');
                text.append(el('b', null, name), el('small', null, unter));
                b.append(i, text);
                b.addEventListener('click', () => {
                    klick();
                    ton('default-select');
                    window.setTimeout(() => this._qsKachelnBauen(), 60);
                });
                return b;
            };
            const online = navigator.onLine !== false;
            const stille = Boolean(bn?.einstellungen?.().nichtStoeren);
            const my = Boolean(ns?.laden?.()?.materialYouEnabled);
            const palette = document.getElementById('Palette-name')?.textContent?.trim();
            const design = T().DESIGNS[T().designWahl()];
            this.qsKacheln.replaceChildren(
                kachel(online ? 'wlan' : 'offline', 'Internet', online ? 'Verbunden' : 'Offline', online, () => this._appStarten(this._app('browser'))),
                kachel('mond', 'Nicht stören', stille ? 'An' : 'Aus', stille, () => bn?.setEinstellung?.('nichtStoeren', !stille)),
                kachel(EICON('palette'), 'Material You', my ? (palette || 'An') : 'Aus', my, () => { ns?.setMaterialYouEnabled?.(!my); }),
                kachel('handy', 'Design', design.name.replace(/^Re-ive! /, ''), true, () => this.designAuf())
            );
        },

        _mitteilungen() {
            const bn = window.Benachrichtigungen;
            const liste = (bn?.verlauf || []).slice(0, 6);
            if (!liste.length) {
                this.qsListe.replaceChildren(el('div', 'Tm-not-leer', 'Keine Mitteilungen'));
                return;
            }
            this.qsListe.replaceChildren(...liste.map(eintrag => this._mitteilung(eintrag)));
        },

        _mitteilung(eintrag) {
            const karte = el('div', `Tm-not${eintrag.gelesen ? '' : ' neu'}`);
            const i = el('i', `Tm-not-icon typ-${eintrag.typ}`);
            const pfad = typeof BN_ICONS !== 'undefined' ? (BN_ICONS[eintrag.typ] || BN_ICONS.info) : SVG.haken;
            i.append(svg(pfad));
            const text = el('div', 'Tm-not-text');
            text.append(el('b', null, eintrag.titel), el('p', null, eintrag.text || eintrag.quelle || ''));
            karte.append(i, text);
            // ← / → wischen = weg (wie am Handy)
            T().wischen(karte, {
                richtung: 'seite', schwelle: 110,
                beiZug: (weg, dx) => {
                    karte.style.transition = 'none';
                    karte.style.transform = `translateX(${dx}px)`;
                    karte.style.opacity = String(Math.max(0.2, 1 - Math.abs(dx) / 260));
                },
                beiEnde: (geschafft, weg, tempo, dx) => {
                    karte.style.removeProperty('transition');
                    if (geschafft) {
                        karte.style.transform = `translateX(${dx < 0 ? -110 : 110}%)`;
                        karte.style.opacity = '0';
                        window.setTimeout(() => {
                            window.Benachrichtigungen?.loeschen?.(eintrag.id);
                            this._mitteilungen();
                            this.aktualisieren();
                        }, 180);
                    } else {
                        karte.style.removeProperty('transform');
                        karte.style.removeProperty('opacity');
                    }
                },
                beiTipp: () => {
                    if (eintrag.url) {
                        this.schnellZu(true);
                        window.openBrowser?.(eintrag.url);
                    }
                }
            });
            return karte;
        },

        // ------------------------------------------------------------------ Alle Apps + Suche

        _schubladeBauen() {
            if (this.schublade) return this.schublade;
            const s = el('div', 'Tm-schublade');
            s.setAttribute('role', 'dialog');
            s.setAttribute('aria-label', 'Alle Apps und Suche');
            const kopf = el('div', 'Tm-sch-kopf');
            const feld = el('label', 'Tm-sch-feld');
            this.eingabe = el('input');
            this.eingabe.type = 'search';
            this.eingabe.placeholder = 'Apps, Musik, Beatmaps, Einstellungen …';
            this.eingabe.autocomplete = 'off';
            this.eingabe.spellcheck = false;
            this.eingabe.setAttribute('enterkeyhint', 'search');
            this.eingabe.addEventListener('input', () => this._suchen());
            this.eingabe.addEventListener('keydown', event => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    const erster = this._treffer?.find(t => !t.inaktiv && t.los);
                    if (erster) this._trefferStarten(erster);
                }
            });
            const zu = knopf('Tm-sch-zu', 'Schließen');
            zu.append(svg('zurueck'));
            zu.addEventListener('click', () => this.schubladeZu());
            feld.append(svg('suche'), this.eingabe);
            kopf.append(zu, feld);
            this.schListe = el('div', 'Tm-sch-liste');
            const griff = el('div', 'Tm-blatt-griff oben');
            griff.append(el('i'));
            s.append(griff, kopf, this.schListe);

            // Ganz oben in der Liste nach unten ziehen = zu
            T().wischen(s, {
                richtung: 'runter', schwelle: 90,
                abbrechen: event => this.schListe.scrollTop > 0 || Boolean(event.target.closest('input')),
                beiZug: weg => { s.style.transition = 'none'; s.style.transform = `translateY(${weg}px)`; },
                beiEnde: geschafft => {
                    s.style.removeProperty('transition');
                    s.style.removeProperty('transform');
                    if (geschafft) this.schubladeZu();
                }
            });
            document.body.append(s);
            this.schublade = s;
            window.addEventListener('astrie-kern-nachgeladen', () => { if (s.classList.contains('ist-offen') && this.eingabe.value.trim()) this._suchen(); });
            return s;
        },

        _schubladeZiehen(weg) {
            const s = this._schubladeBauen();
            if (!s.classList.contains('zieht')) {
                this.eingabe.value = '';
                this._suchen();
            }
            s.classList.add('zieht');
            s.style.transform = `translateY(${Math.max(0, window.innerHeight - weg * 1.4)}px)`;
        },

        schubladeAuf({ suchen = false } = {}) {
            const s = this._schubladeBauen();
            if (!s.classList.contains('zieht') && !s.classList.contains('ist-offen')) {
                this.eingabe.value = '';
                this._suchen();
            }
            s.classList.remove('zieht');
            s.style.removeProperty('transform');
            void s.offsetWidth;
            s.classList.add('ist-offen');
            T().zurueckVormerken();
            window.Orbit?._musikLaden?.();
            if (suchen) this.eingabe.focus({ preventScroll: true });
            ton('menu-open');
        },

        schubladeZu(still = false) {
            const s = this.schublade;
            if (!s) return;
            const warOffen = s.classList.contains('ist-offen');
            s.classList.remove('ist-offen', 'zieht');
            s.style.removeProperty('transform');
            this.eingabe.blur();
            if (warOffen && !still) ton('menu-close');
        },

        _suchen() {
            const q = this.eingabe.value;
            if (!q.trim()) {
                this._treffer = null;
                this._alleApps();
                return;
            }
            const orbit = window.Orbit;
            let treffer = [];
            if (orbit?.treffer) {
                // Befehle für Fenster, Sternbilder & Co. gibt es am Handy nicht
                treffer = orbit.treffer(q).filter(t => !['befehle', 'einstellungen'].includes(t.gruppe) || !NUR_DESKTOP.test(`${t.titel} ${t.unter || ''}`));
                orbit._beatmapsPlanen?.(q);
            } else {
                const n = q.toLowerCase();
                treffer = this._apps().filter(app => `${app.name} ${app.worte || ''}`.toLowerCase().includes(n))
                    .map(app => ({ gruppe: 'apps', titel: app.name, unter: 'App', icon: app.icon, los: app.los }));
            }
            const n = q.trim().toLowerCase();
            const eigene = [
                { titel: 'Schnelleinstellungen', unter: 'Helligkeit, Lautstärke, Mitteilungen', worte: 'schnell quick helligkeit lautstärke mitteilungen benachrichtigungen', los: () => this.schnellAuf() },
                { titel: 'Design wechseln', unter: 'Touch-Oberfläche: Material, Orbit Touch, Sticker, Expressive', worte: 'design aussehen touch theme stil orbit sticker material expressive', los: () => { this.schnellAuf(); this.designAuf(); } }
            ].filter(b => `${b.titel} ${b.worte}`.toLowerCase().includes(n));
            treffer.push(...eigene.map(b => ({ gruppe: 'befehle', icon: ICON('settings'), ...b })));
            // Apps von Mods (Verknüpfungen) – die Orbit-Suche kennt sie nicht
            if (orbit?.treffer) {
                const modTreffer = this._modApps().filter(app => app.worte.toLowerCase().includes(n))
                    .map(app => ({ gruppe: 'apps', titel: app.name, unter: app.info, bild: app.bild, icon: ICON('handyman'), los: app.los }));
                // hinter die anderen Apps (sonst ganz nach vorn, nach dem besten Treffer)
                const nachApps = treffer.findLastIndex(t => t.gruppe === 'apps' && !t.bester) + 1 || treffer.findLastIndex(t => t.bester) + 1;
                treffer.splice(nachApps, 0, ...modTreffer);
            }
            this._treffer = treffer;
            const liste = this.schListe;
            liste.replaceChildren();
            if (!treffer.length) {
                liste.append(el('div', 'Tm-leer', 'Nichts gefunden. (｡•́︿•̀｡)'));
                return;
            }
            const gruppen = orbit?.GRUPPEN || {};
            let gruppe = null;
            treffer.forEach(t => {
                const name = t.bester ? 'Bester Treffer' : (gruppen[t.gruppe] || t.gruppe);
                if (name !== gruppe) {
                    gruppe = name;
                    liste.append(el('h4', 'Tm-gruppe', name));
                }
                const z = el('button', `Tm-treffer${t.inaktiv ? ' inaktiv' : ''}${t.bester ? ' bester' : ''}`);
                z.type = 'button';
                const bild = el('span', 'Tm-treffer-bild');
                if (t.bild) {
                    const img = el('img');
                    img.alt = '';
                    img.loading = 'lazy';
                    img.src = t.bild;
                    img.addEventListener('error', () => img.replaceWith(maske(t.icon)), { once: true });
                    bild.append(img);
                    bild.classList.add('voll');
                } else if (t.icon) {
                    bild.append(/file_osu/.test(t.icon) ? Object.assign(el('img'), { src: t.icon, alt: '' }) : maske(t.icon));
                }
                const text = el('span', 'Tm-treffer-text');
                text.append(el('b', null, t.titel), el('small', null, t.unter || ''));
                z.append(bild, text);
                const wert = t.regler ? t.regler.text() : t.wert;
                if (wert) z.append(el('span', `Tm-wert${wert === 'an' ? ' an' : ''}`, wert));
                if (!t.inaktiv) z.addEventListener('click', () => this._trefferStarten(t));
                liste.append(z);
            });
        },

        _trefferStarten(t) {
            this.schubladeZu(true);
            ton('default-select');
            window.dispatchEvent(new CustomEvent('astrie-orbit', { detail: { art: 'kern', gruppe: t.gruppe } }));
            try {
                const r = t.los?.();
                r?.catch?.(fehler => console.error('[Touch] Aktion fehlgeschlagen:', fehler));
            } catch (fehler) {
                console.error('[Touch] Aktion fehlgeschlagen:', fehler);
            }
            window.setTimeout(() => this.aktualisieren(), 60);
        },

        _alleApps() {
            const apps = this._apps();
            const liste = this.schListe;
            liste.replaceChildren();
            const widgets = this._modWidgets();
            if (widgets.length) {
                liste.append(el('h4', 'Tm-gruppe', 'Von deinen Mods'));
                const reihe = el('div', 'Tm-mws');
                reihe.append(...widgets.map(w => this._modWidget(w)));
                liste.append(reihe);
            }
            Object.entries(ARTEN).forEach(([art, name]) => {
                const teil = apps.filter(app => (app.art || 'system') === art);
                if (!teil.length) return;
                liste.append(el('h4', 'Tm-gruppe', name));
                const raster = el('div', 'Tm-raster in-liste');
                raster.append(...teil.map(app => this._appIcon(app)));
                liste.append(raster);
            });
        },

        // ------------------------------------------------------------------ Design-Auswahl

        designAuf() {
            this.designZu(true);
            const huelle = el('div', 'Tm-design');
            const schatten = el('div', 'Tm-design-schatten');
            schatten.addEventListener('click', () => this.designZu());
            const blatt = el('div', 'Tm-design-blatt');
            blatt.setAttribute('role', 'dialog');
            blatt.setAttribute('aria-label', 'Design wählen');
            const griff = el('div', 'Tm-blatt-griff oben');
            griff.append(el('i'));
            blatt.append(griff, el('h3', null, 'Design der Touch-Oberfläche'), el('p', 'Tm-design-satz', 'Wie AstrieOS auf deinem Touchscreen aussieht. Du kannst jederzeit wechseln.'));
            const touch = T();
            const aktuell = touch.designWahl();
            const karten = el('div', 'Tm-design-karten');
            Object.entries(touch.DESIGNS).forEach(([id, d]) => {
                const fertig = d.fertig && touch._designs[id];
                const k = el('button', `Tm-design-karte${id === aktuell ? ' an' : ''}${fertig ? '' : ' bald'}`);
                k.type = 'button';
                k.disabled = !fertig;
                k.setAttribute('aria-pressed', String(id === aktuell));
                const vorschau = el('span', `Tm-vorschau v-${id}`);
                vorschau.setAttribute('aria-hidden', 'true');
                for (let n = 0; n < 4; n++) vorschau.append(el('i'));
                const text = el('span', 'Tm-design-text');
                text.append(el('b', null, d.name), el('small', null, fertig ? d.info : `${d.info} · kommt bald`));
                k.append(vorschau, text);
                if (id === aktuell) k.append(svg('haken', 'Tm-design-haken'));
                else if (!fertig) k.append(el('span', 'Tm-bald', 'Bald'));
                k.addEventListener('click', () => {
                    if (!fertig) return;
                    ton('default-select');
                    this.designZu(true);
                    this.schnellZu(true);
                    touch.designSetzen(id);
                });
                karten.append(k);
            });
            // Farbschema: Wie das System · Hell · Dunkel (gilt für alle Designs)
            const schemaReihe = el('div', 'Tm-schema-reihe');
            schemaReihe.setAttribute('role', 'radiogroup');
            schemaReihe.setAttribute('aria-label', 'Farbschema');
            const SCHEMA_TEXT = { system: 'System', hell: 'Hell', dunkel: 'Dunkel' };
            const schemaKnoepfe = touch.SCHEMATA.map(schema => {
                const b = knopf('Tm-schema-knopf', null);
                b.setAttribute('role', 'radio');
                b.dataset.schema = schema;
                b.append(svg(schema === 'system' ? 'auto' : schema === 'hell' ? 'sonne' : 'mond'), el('span', null, SCHEMA_TEXT[schema]));
                b.addEventListener('click', () => {
                    ton('default-select');
                    touch.schemaSetzen(schema);
                    markieren();
                });
                return b;
            });
            const markieren = () => schemaKnoepfe.forEach(b => {
                const an = b.dataset.schema === touch.schema();
                b.classList.toggle('an', an);
                b.setAttribute('aria-checked', String(an));
            });
            markieren();
            schemaReihe.append(...schemaKnoepfe);
            const fertigKnopf = knopf('Tm-design-ok', null);
            fertigKnopf.textContent = 'Fertig';
            fertigKnopf.addEventListener('click', () => this.designZu());
            blatt.append(karten, el('h4', 'Tm-schema-titel', 'Farbschema'), schemaReihe, fertigKnopf);
            huelle.append(schatten, blatt);
            document.body.append(huelle);
            this.designBlatt = huelle;
            T().wischen(blatt, {
                richtung: 'runter', schwelle: 80,
                beiZug: weg => { blatt.style.transition = 'none'; blatt.style.transform = `translateY(${weg}px)`; },
                beiEnde: geschafft => {
                    blatt.style.removeProperty('transition');
                    blatt.style.removeProperty('transform');
                    if (geschafft) this.designZu();
                }
            });
            requestAnimationFrame(() => huelle.classList.add('ist-offen'));
            T().zurueckVormerken();
            ton('menu-open');
        },

        designZu(still = false) {
            const huelle = this.designBlatt;
            if (!huelle) return;
            this.designBlatt = null;
            huelle.classList.remove('ist-offen');
            window.setTimeout(() => huelle.remove(), 260);
            if (!still) ton('menu-close');
        }
    };

    window.TouchMaterial = Material;

    // Mods ändern ihre Verknüpfungen/Widgets → das aktive Touch-Design zeichnet neu
    const modsNeu = () => {
        const t = window.Touch;
        const d = t?.aktiv ? t._designs?.[t.design] : null;
        if (!d?.root || d.root.hidden) return;
        if (d.schublade?.classList.contains('ist-offen') && !d.eingabe?.value.trim()) d._alleApps();
        d.aktualisieren();
    };
    ['astrie-mod-verknuepfungen', 'astrie-mod-widgets', 'astrie-mods-changed'].forEach(typ => window.addEventListener(typ, modsNeu));
    const anmelden = () => window.Touch?.registrieren('material', Material);
    if (window.Touch) anmelden();
    else document.addEventListener('DOMContentLoaded', anmelden, { once: true });
})();
