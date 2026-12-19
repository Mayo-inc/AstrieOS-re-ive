/* TV-Ansichten – die Apps im TV-Modus als große Vollbild-Seiten für den Controller.
 *
 *   mediaplayer  Bühne: großes Cover, Steuerung, „Als Nächstes“, Visualizer (R-Stick ↕ = Lautstärke)
 *   datein       Karten mit Vorschau, Kategorien per LB/RB, Aktionen rechts
 *   erfolge      Fortschrittsring + Kacheln, Filter per LB/RB
 *   mods         Store: Entdecken / Installiert / Updates
 *   osu          Songauswahl, „Spielen“ mit Controller-Cursor (Stick + A/X)
 *   wechsler     offene Apps als große Karten (Home zweimal / Ansicht-Taste)
 *   einaus       Sperren, Desktop, Konto, Neu laden (Home halten)
 * Jede Ansicht ist eine eigene Controller-Ebene (über der TV-Startseite, unter Fenstern). Daten und Aktionen
 * kommen aus den echten Apps (Mediaplayer, Dateinmanager, UserStatus, AstrieMods …), hier ist nur die Oberfläche. */
const TVAnsichten = {
    Z: 450000,
    root: null,
    id: null,
    def: null,
    ctx: null,
    _token: 0,

    T: name => `/Res/Bild/Icon/Topbar/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`,
    E: name => `/Res/Bild/Icon/EInstellungen/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`,
    M: name => `/Res/Bild/Icon/Mediaplayer/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`,
    W: name => `/Res/Bild/Icon/Window/${name}`,

    // ------------------------------------------------------------------ Bausteine

    _el(tag, klasse, text) {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    },

    _knopf(klasse, text, fn) {
        const b = this._el('button', klasse, text);
        b.type = 'button';
        if (fn) b.addEventListener('click', fn);
        return b;
    },

    _img(src, klasse = '') {
        const img = this._el('img', klasse);
        img.src = src;
        img.alt = '';
        img.draggable = false;
        return img;
    },

    _svg(pfad, klasse = 'Tv-a-svg') {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('class', klasse);
        svg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', pfad);
        svg.append(path);
        return svg;
    },

    _bildUrl(url) { return `url("${String(url).replace(/["\\\n\r]/g, '')}")`; },
    _ton(name) { try { window.Sound?.play?.(name); } catch { /* egal */ } },
    _zeit(s) { return Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00'; },
    _tv() { return window.TVModus; },

    /** Mediaplayer laden (ohne sein Panel zu zeigen) und auf die Bibliothek warten. */
    async _mpBereit() {
        if (!window.Mediaplayer?.bound) {
            const warOffen = document.querySelector('.Mediaplayer-placeholder.Open');
            await window.AstrieRuntime?.open?.('musikplayer');
            if (!warOffen) document.querySelector('.Mediaplayer-placeholder')?.classList.remove('Open');
        }
        await window.Mediaplayer?.libraryReady;
        return window.Mediaplayer;
    },

    _cover(track) {
        if (!track) return '';
        const mp = window.Mediaplayer;
        const files = track.files || [];
        const wanted = (track.beatmap?.backgroundFilename || '').split('/').pop().toLowerCase();
        const cover = (wanted && files.find(a => a.name.toLowerCase().split('/').pop() === wanted))
            || files.find(a => /\.(png|jpe?g|webp|gif|apng)$/i.test(a.name));
        return cover && mp?.assetUrl ? mp.assetUrl(track, cover) : '';
    },

    _bpm(beatmap) {
        const punkt = (beatmap?.timingPoints || []).find(p => p.uninherited !== false && p.beatLength > 0);
        return punkt ? Math.round(60000 / punkt.beatLength) : 0;
    },

    /** Dateiauswahl öffnen. Browser erlauben das nur nach Maus/Tastatur – der Controller zählt nicht als
     *  „Nutzer-Geste“. Dann fragt ein Popup kurz nach einem Klick (oder Enter) und öffnet sie danach. */
    async _dateienWaehlen(accept, titel = 'Dateien hinzufügen') {
        const input = this._el('input');
        input.type = 'file';
        input.multiple = true;
        input.accept = accept;
        input.hidden = true;
        document.body.append(input);
        const gewaehlt = new Promise(resolve => {
            input.addEventListener('change', () => resolve([...input.files]), { once: true });
            input.addEventListener('cancel', () => resolve([]), { once: true });
        });
        const oeffnen = () => {
            try {
                if (input.showPicker) input.showPicker();
                else if (navigator.userActivation && !navigator.userActivation.isActive) return false;
                else input.click();
                return true;
            } catch { return false; }
        };
        try {
            if (!oeffnen()) {
                const ok = await window.Popup?.confirm?.('Die Dateiauswahl öffnet der Browser nur nach einem Maus­klick oder Enter auf der Tastatur – klick einfach auf „Dateien wählen“. Oder zieh die Dateien direkt auf den Bildschirm.', {
                    title, confirmLabel: 'Dateien wählen', cancelLabel: 'Abbrechen'
                });
                if (!ok) return [];
                if (!oeffnen()) {
                    window.Popup?.toast?.('Mit dem Controller allein geht die Dateiauswahl leider nicht. Nimm kurz Maus oder Tastatur – oder zieh die Dateien auf den Bildschirm.', { title, type: 'warning' });
                    return [];
                }
            }
            return await gewaehlt;
        } finally {
            window.setTimeout(() => input.remove(), 1000);
        }
    },

    /** Dateien auf die Ansicht ziehen = hochladen. */
    _ablage(ctx, text, beiDateien) {
        const hinweis = this._el('div', 'Tv-a-ablage');
        hinweis.append(this._el('b', null, 'Loslassen zum Hinzufügen'), this._el('span', null, text));
        ctx.root.append(hinweis);
        let tiefe = 0;
        const hatDateien = event => [...(event.dataTransfer?.types || [])].includes('Files');
        ctx.an(ctx.root, 'dragenter', event => { if (!hatDateien(event)) return; event.preventDefault(); tiefe++; ctx.root.classList.add('ist-ziehen'); });
        ctx.an(ctx.root, 'dragover', event => { if (hatDateien(event)) event.preventDefault(); });
        ctx.an(ctx.root, 'dragleave', () => { tiefe = Math.max(0, tiefe - 1); if (!tiefe) ctx.root.classList.remove('ist-ziehen'); });
        ctx.an(ctx.root, 'drop', event => {
            if (!hatDateien(event)) return;
            event.preventDefault();
            tiefe = 0;
            ctx.root.classList.remove('ist-ziehen');
            const dateien = [...(event.dataTransfer.files || [])];
            if (dateien.length) beiDateien(dateien);
        });
    },

    /** Kleines Auswahlmenü (Optionen) – das Popup lässt sich mit dem Controller bedienen. */
    async _menue(titel, eintraege) {
        const wahl = await window.Popup?.choose?.('', eintraege.map(([value, label, description = '']) => ({ value, label, description })), { title: titel, cancelLabel: 'Zurück' });
        return wahl || null;
    },

    // ------------------------------------------------------------------ Öffnen / Schließen

    offen() { return Boolean(this.root?.isConnected); },

    async oeffnen(id, optionen = {}) {
        const def = this.ANSICHTEN[id];
        if (!def) return;
        this.schliessen(true);
        const token = ++this._token;
        const tv = this._tv();
        const root = this._el('div', `Tv-ansicht Tv-a-${id}`);
        root.setAttribute('role', 'dialog');
        root.setAttribute('aria-label', def.titel);
        if (def.hintergrund !== false) root.append(this._el('div', 'Tv-hg'));
        const ctx = { root, aufraeumen: [], signal: new AbortController() };
        ctx.weg = fn => ctx.aufraeumen.push(fn);
        ctx.an = (ziel, typ, fn, opt = {}) => ziel?.addEventListener(typ, fn, { ...opt, signal: ctx.signal.signal });
        ctx.aktuell = () => token === this._token && root.isConnected;

        if (def.kopf !== false) {
            const kopf = this._el('div', 'Tv-kopf Tv-a-kopf');
            const icon = this._el('div', `Tv-a-appic ${def.farbe || ''}`);
            if (def.icon) icon.append(this._img(def.icon));
            const name = this._el('div', 'Tv-name');
            ctx.unterEl = this._el('small', null, '');
            name.append(this._el('b', null, def.titel), ctx.unterEl);
            const rechts = this._el('div', 'Tv-kopf-rechts');
            const uhr = this._el('span', 'Tv-uhr', tv?._uhr?.() || '');
            rechts.append(tv?._controllerChip?.() || '', uhr);
            const timer = window.setInterval(() => { uhr.textContent = tv?._uhr?.() || ''; }, 15000);
            ctx.weg(() => window.clearInterval(timer));
            kopf.append(icon, name, rechts);
            root.append(kopf);
        }
        ctx.unter = text => { if (ctx.unterEl) ctx.unterEl.textContent = text; };
        ctx.inhalt = this._el('div', 'Tv-a-inhalt');
        ctx.hinweisPlatz = this._el('div', 'Tv-a-hinweise');
        ctx.hinweise = (liste, links = '') => {
            const leiste = tv?._hinweise?.(liste, links);
            if (leiste) ctx.hinweisPlatz.replaceChildren(leiste);
        };
        root.append(ctx.inhalt, ctx.hinweisPlatz);
        ctx.inhalt.append(this._el('p', 'Tv-a-laedt', 'Lädt …'));
        document.body.append(root);
        this.root = root;
        this.id = id;
        this.def = def;
        this.ctx = ctx;
        window.Menue?.schliessen?.(true);
        tv?.schnellmenueZu?.(true);
        requestAnimationFrame(() => root.classList.add('ist-offen'));
        this._ton('menu-open');
        try {
            await def.bauen.call(this, ctx, optionen);
        } catch (error) {
            console.error(`[TV-Ansichten] ${id} konnte nicht gebaut werden:`, error);
            if (ctx.aktuell()) ctx.inhalt.replaceChildren(this._el('p', 'Tv-a-leer', `Das ging gerade nicht: ${error.message || error}`));
        }
        if (!ctx.aktuell()) return;
        ctx.inhalt.querySelector(':scope > .Tv-a-laedt')?.remove();
        this.fokusStart();
    },

    fokusStart() {
        if (!this.root) return;
        const ziel = this.root.querySelector('.Ct-start') || window.Controller?._fokussierbar?.(this.root)?.[0];
        if (ziel) requestAnimationFrame(() => window.Controller?.fokussieren?.(ziel));
    },

    schliessen(leise = false) {
        const root = this.root;
        if (!root) return;
        this.ctx?.signal.abort();
        this.ctx?.aufraeumen.forEach(fn => { try { fn(); } catch { /* egal */ } });
        this.root = null;
        this.id = null;
        this.def = null;
        this.ctx = null;
        root.classList.remove('ist-offen');
        root.remove();
        if (!leise) {
            this._ton('menu-close');
            this._tv()?._fokusZurueck?.();
        }
    },

    taste(name) {
        if (!this.def?.taste) return false;
        return Boolean(this.def.taste.call(this, name, this.ctx));
    },

    zurueck() {
        if (this.def?.zurueck?.call(this, this.ctx)) return;
        this.schliessen();
    },

    /** Tabs-Leiste (LB/RB). */
    _tabs(ctx, liste, aktiv, wechseln) {
        const leiste = this._el('div', 'Tv-a-tabs');
        // Über TVModus._taste: dann wechseln die Symbole mit (Controller ↔ Tastatur)
        const lb = this._tv()?._taste?.('LB') || this._el('span', 'Tv-taste Tv-t-lb', 'LB');
        const rb = this._tv()?._taste?.('RB') || this._el('span', 'Tv-taste Tv-t-rb', 'RB');
        leiste.append(lb);
        liste.forEach(([id, text]) => {
            const tab = this._knopf(`Tv-a-tab${id === aktiv ? ' ist-an' : ''}`, text, () => wechseln(id));
            tab.dataset.tab = id;
            tab.tabIndex = -1; // Tabs wechselt man mit LB/RB, nicht mit dem Steuerkreuz
            leiste.append(tab);
        });
        leiste.append(rb);
        // Aktiven Tab ins Bild holen (viele Tabs auf schmalen Bildschirmen)
        requestAnimationFrame(() => {
            const an = leiste.querySelector('.ist-an');
            if (an && leiste.scrollWidth > leiste.clientWidth) leiste.scrollLeft = an.offsetLeft - leiste.offsetLeft - leiste.clientWidth / 2 + an.offsetWidth / 2;
        });
        return leiste;
    },

    _tabSchritt(liste, aktiv, schritt) {
        const ids = liste.map(([id]) => id);
        return ids[(ids.indexOf(aktiv) + schritt + ids.length) % ids.length];
    },

    // ------------------------------------------------------------------ Ansichten

    ANSICHTEN: {}
};

// ==================================================================== Mediaplayer
TVAnsichten.ANSICHTEN.mediaplayer = {
    titel: 'Mediaplayer',
    icon: TVAnsichten.T('music_note_2'),
    farbe: 'b4',
    hintergrund: false,

    async bauen(ctx) {
        ctx.root.prepend(this._el('div', 'Tv-mp-hg'));
        ctx.root.classList.toggle('ohne-viz', window.Nutzerspeicher?.getSetting?.('tvMpVisualizer', true) === false);
        const mp = await this._mpBereit();
        if (!ctx.aktuell()) return;
        if (!mp?.tracks?.length) {
            ctx.unter('Noch keine Musik');
            const leer = this._el('div', 'Tv-a-leer');
            const knoepfe = this._el('div', 'Tv-a-knoepfe');
            knoepfe.append(this._knopf('Tv-a-knopf Ct-start', 'Dateien hinzufügen', () => this.ANSICHTEN.mediaplayer.hochladen.call(this, ctx)),
                this._knopf('Tv-a-pille', 'osu!-Beatmaps suchen', () => { this.schliessen(true); window.openBrowser?.('astrie://osu'); }));
            leer.append(this._el('b', null, 'Noch keine Lieder (｡•́︿•̀｡)'),
                this._el('span', null, 'Lade Musik, Videos oder osu!-Beatmaps (.osz) hoch – oder zieh sie einfach hierher.'), knoepfe);
            ctx.inhalt.replaceChildren(leer);
            this._ablage(ctx, 'Musik, Videos, osu!-Maps (.osz/.osu)', dateien => this.ANSICHTEN.mediaplayer._importieren.call(this, ctx, dateien));
            ctx.hinweise([['A', 'Auswählen'], ['B', 'Zurück']]);
            return;
        }
        const P = {
            shuffle: 'M10.6 9.2 5.4 4 4 5.4l5.2 5.2zM14.5 4l2 2L4 18.6 5.4 20 18 7.5l2 2V4zm.3 9.4-1.4 1.4 3.1 3.1L14.5 20H20v-5.5l-2 2z',
            zurueck: 'M6 6h2v12H6zm3.5 6 8.5 6V6z',
            vor: 'M16 6h2v12h-2zM6 18l8.5-6L6 6z',
            play: 'M8 5v14l11-7z',
            pause: 'M6 5h4v14H6zm8 0h4v14h-4z',
            spulen: 'M11 18V6l-8.5 6zm.5-6 8.5 6V6z'
        };
        const cover = this._el('div', 'Tv-mp-cover');
        const info = this._el('div', 'Tv-mp-info');
        const art = this._el('small');
        const titel = this._el('h1');
        const kuenstler = this._el('p');
        const badges = this._el('div', 'Tv-mp-badges');
        info.append(art, titel, kuenstler, badges);
        const fort = this._el('div', 'Tv-mp-fort');
        const leiste = this._el('div', 'Tv-mp-leiste');
        const fuellung = this._el('i');
        leiste.append(fuellung);
        const zeiten = this._el('div', 'Tv-mp-zeiten');
        const jetztZeit = this._el('span', null, '0:00');
        const gesamtZeit = this._el('span', null, '0:00');
        zeiten.append(jetztZeit, gesamtZeit);
        fort.append(leiste, zeiten);

        const knoepfe = this._el('div', 'Tv-mp-knoepfe');
        const rund = (pfad, label, fn, klasse = '') => {
            const b = this._knopf(`Tv-mp-rund ${klasse}`.trim(), null, fn);
            b.setAttribute('aria-label', label);
            b.append(this._svg(pfad));
            return b;
        };
        const shuffle = rund(P.shuffle, 'Zufällig', () => {
            const an = !window.Nutzerspeicher?.getSetting?.('mediaplayerShuffle', false);
            window.Nutzerspeicher?.setSetting?.('mediaplayerShuffle', an);
            document.querySelector('[data-player-shuffle]')?.setAttribute('aria-pressed', String(an));
            zeigen();
        });
        const play = rund(P.pause, 'Pause', () => mp.togglePlayback(), 'ist-gross Ct-start');
        const A = this.ANSICHTEN.mediaplayer;
        knoepfe.append(shuffle, rund(P.zurueck, 'Vorheriges Lied', () => mp.step(-1)), play, rund(P.vor, 'Nächstes Lied', () => mp.step(1)),
            rund(P.spulen, '10 Sekunden zurück', () => { mp.audio.currentTime = Math.max(0, mp.audio.currentTime - 10); }),
            rund(A.P_HOCHLADEN, 'Dateien hinzufügen – Musik, Videos, osu!-Maps', () => A.hochladen.call(this, ctx), 'ist-leise'),
            rund(A.P_MEHR, 'Optionen', () => A.optionen.call(this, ctx), 'ist-leise'));

        const naechsteTitel = this._el('h2', 'Tv-titel', 'Als Nächstes');
        const naechste = this._el('div', 'Tv-mp-naechste');
        const viz = this._el('div', 'Tv-mp-viz');
        const balken = Array.from({ length: 56 }, () => viz.appendChild(this._el('i')));
        const oben = this._el('div', 'Tv-mp-oben');
        oben.append(cover, this._el('div', 'Tv-mp-rechts'));
        oben.lastChild.append(info, fort, knoepfe);
        ctx.inhalt.replaceChildren(viz, oben, naechsteTitel, naechste);

        const hg = ctx.root.querySelector('.Tv-mp-hg');
        ctx.videoBox = this._el('div', 'Tv-mp-videobox');
        hg.after(ctx.videoBox);
        const kiaiChip = this._el('span', 'Tv-mp-kiai', 'KIAI');
        cover.append(kiaiChip);
        ctx.weg(() => A._videoWeg.call(this, ctx));
        this._ablage(ctx, 'Musik, Videos, osu!-Maps (.osz/.osu)', dateien => A._importieren.call(this, ctx, dateien));
        // Kino: läuft ein Video, blendet die Oberfläche nach 3 s ohne Eingabe aus
        const wach = () => {
            ctx.root.classList.remove('ist-kino');
            window.clearTimeout(ctx._kinoTimer);
            ctx._kinoTimer = window.setTimeout(() => {
                if (ctx.aktuell() && ctx.video && !mp.audio.paused) ctx.root.classList.add('ist-kino');
            }, 3000);
        };
        ctx.wach = wach;
        ['astrie-controller-taste', 'pointermove', 'keydown'].forEach(typ => ctx.an(window, typ, wach));
        ctx.an(ctx.root, 'astrie-fokus', wach);
        ctx.weg(() => window.clearTimeout(ctx._kinoTimer));
        let letzterTrack = null;
        const zeigen = () => {
            const track = mp.tracks[mp.currentIndex] || mp.tracks[0];
            A._video.call(this, ctx, track);
            wach();
            const osu = track?.type === 'osu';
            const url = this._cover(track);
            cover.style.backgroundImage = url ? this._bildUrl(url) : '';
            cover.classList.toggle('ist-leer', !url);
            hg.style.backgroundImage = url ? this._bildUrl(url) : '';
            const was = osu ? ' · osu!-BEATMAP' : track?.type === 'video' ? ' · VIDEO' : '';
            art.textContent = `${mp.audio.paused ? 'PAUSIERT' : 'JETZT LÄUFT'}${was}`;
            titel.textContent = track?.title || 'Unbekannt';
            kuenstler.textContent = track?.artist || 'Unbekannt';
            const teile = [];
            if (track?.type === 'video') teile.push(ctx.video?.videoHeight ? `Video · ${ctx.video.videoHeight}p` : 'Video');
            else if (ctx.video) teile.push(osu ? 'Beatmap-Video' : 'Cover-Video');
            if (osu) {
                const bpm = this._bpm(track.beatmap);
                if (track.beatmap?.difficultyName) teile.push(track.beatmap.difficultyName);
                if (bpm) teile.push(`${bpm} BPM`);
                if (track.beatmap?.creator) teile.push(`von ${track.beatmap.creator}`);
            }
            if (window.Nutzerspeicher?.getSetting?.('mediaplayerShuffle', false)) teile.push('Zufällig');
            badges.replaceChildren(...teile.map(t => this._el('span', null, t)));
            shuffle.classList.toggle('ist-an', Boolean(window.Nutzerspeicher?.getSetting?.('mediaplayerShuffle', false)));
            play.replaceChildren(this._svg(mp.audio.paused ? P.play : P.pause));
            play.setAttribute('aria-label', mp.audio.paused ? 'Abspielen' : 'Pause');
            ctx.unter(`${mp.tracks.length} ${mp.tracks.length === 1 ? 'Lied' : 'Lieder'} · ${mp.audio.paused ? 'pausiert' : 'spielt'}`);
            if (letzterTrack !== track) {
                letzterTrack = track;
                const start = Math.max(0, mp.currentIndex);
                const liste = [];
                for (let i = 1; i <= Math.min(8, mp.tracks.length - 1); i++) liste.push((start + i) % mp.tracks.length);
                naechste.replaceChildren(...liste.map(index => {
                    const t = mp.tracks[index];
                    const karte = this._knopf('Tv-mp-karte', null, () => mp.select(index, true));
                    const bild = this._el('i');
                    const c = this._cover(t);
                    if (c) bild.style.backgroundImage = this._bildUrl(c);
                    const text = this._el('span');
                    text.append(this._el('b', null, t.title || 'Unbekannt'), this._el('small', null, t.artist || (t.type === 'osu' ? 'osu!' : 'Unbekannt')));
                    karte.append(bild, text);
                    return karte;
                }));
                naechsteTitel.hidden = !liste.length;
            }
        };
        const laut = () => window.Nutzerspeicher?.audioSetting?.('musicVolume') ?? 60;
        const hinweise = () => ctx.hinweise([['A', 'Auswählen'], ['X', 'Optionen'], ['LB/RB', 'Lied'], ['LT/RT', 'Spulen'], ['B', 'Zurück']], `R-Stick ↕ Lautstärke ${laut()} %`);
        ctx.lautZeigen = hinweise;
        hinweise();
        zeigen();
        ['play', 'pause', 'loadstart', 'loadedmetadata', 'ended'].forEach(typ => ctx.an(mp.audio, typ, zeigen));
        ctx.zeigen = zeigen;

        const daten = new Uint8Array(256);
        window.RenderKern?.run('tv-mediaplayer', () => {
            if (!ctx.aktuell()) return false;
            const a = mp.audio;
            const anteil = a.duration ? a.currentTime / a.duration : 0;
            fuellung.style.width = `${(anteil * 100).toFixed(2)}%`;
            jetztZeit.textContent = this._zeit(a.currentTime);
            gesamtZeit.textContent = this._zeit(a.duration);
            const analyser = mp.analyser;
            if (analyser && !a.paused) {
                analyser.getByteFrequencyData(daten);
                const schritt = Math.floor(Math.min(daten.length, analyser.frequencyBinCount) * 0.7 / balken.length) || 1;
                balken.forEach((b, i) => { b.style.transform = `scaleY(${(0.04 + daten[i * schritt] / 255 * 0.96).toFixed(3)})`; });
            } else if (!ctx._vizRuhig) {
                ctx._vizRuhig = true;
                balken.forEach(b => { b.style.transform = 'scaleY(0.04)'; });
            }
            if (!a.paused) ctx._vizRuhig = false;
            A._videoSync(ctx, a);
            // Kiai: Cover leuchtet, auf jedem Schlag ein kleiner Puls
            const osuState = window.Osu?.state;
            const kiai = Boolean(!a.paused && osuState?.kiai && window.Osu?.options?.().enabled);
            if (kiai !== ctx._kiai) { ctx._kiai = kiai; ctx.root.classList.toggle('ist-kiai', kiai); }
            if (kiai && osuState.lastBeat !== ctx._schlag) {
                ctx._schlag = osuState.lastBeat;
                cover.classList.remove('ist-schlag');
                void cover.offsetWidth;
                cover.classList.add('ist-schlag');
            }
            return true;
        }, { priority: 30 });
    },

    taste(name, ctx) {
        const mp = window.Mediaplayer;
        if (!mp?.tracks?.length) return false;
        if (name === 'LB' || name === 'RB') { mp.step(name === 'RB' ? 1 : -1); return true; }
        if (name === 'LT' || name === 'RT') { mp.audio.currentTime = Math.max(0, mp.audio.currentTime + (name === 'RT' ? 10 : -10)); return true; }
        if (name === 'X') { this.ANSICHTEN.mediaplayer.optionen.call(this, ctx); return true; }
        return false;
    },

    P_HOCHLADEN: 'M11 16V7.85l-2.6 2.6L7 9l5-5 5 5-1.4 1.45-2.6-2.6V16zm-5 4q-.825 0-1.412-.587T4 18v-3h2v3h12v-3h2v3q0 .825-.587 1.413T18 20z',
    P_MEHR: 'M6 14q-.825 0-1.412-.587T4 12t.588-1.412T6 10t1.413.588T8 12t-.587 1.413T6 14m6 0q-.825 0-1.412-.587T10 12t.588-1.412T12 10t1.413.588T14 12t-.587 1.413T12 14m6 0q-.825 0-1.412-.587T16 12t.588-1.412T18 10t1.413.588T20 12t-.587 1.413T18 14',
    TYPEN: 'audio/*,video/*,image/*,.mp3,.ogg,.oga,.ogx,.wav,.m4a,.aac,.flac,.opus,.mp4,.webm,.mov,.m4v,.ogv,.osz,.osu,.osb',

    async hochladen(ctx) {
        const dateien = await this._dateienWaehlen(this.ANSICHTEN.mediaplayer.TYPEN, 'Musik hinzufügen');
        if (dateien.length) await this.ANSICHTEN.mediaplayer._importieren.call(this, ctx, dateien);
    },

    async _importieren(ctx, dateien) {
        const mp = await this._mpBereit();
        if (!mp?.importFiles) return;
        const vorher = mp.tracks.length;
        ctx.root.classList.add('ist-laedt');
        try {
            await mp.importFiles(dateien);
        } finally {
            ctx.root.classList.remove('ist-laedt');
        }
        if (!ctx.aktuell()) return;
        if (mp.tracks.length > vorher && mp.audio.paused) mp.select(vorher, true);
        // Vorher leer → die Ansicht mit Inhalt neu aufbauen
        if (!vorher && mp.tracks.length) this.oeffnen('mediaplayer');
        else ctx.zeigen?.();
    },

    async optionen(ctx) {
        const mp = window.Mediaplayer;
        const ns = window.Nutzerspeicher;
        const an = wert => (wert ? 'an' : 'aus');
        const zufall = Boolean(ns?.getSetting?.('mediaplayerShuffle', false));
        const video = ns?.getSetting?.('tvMpVideo', true) !== false;
        const viz = ns?.getSetting?.('tvMpVisualizer', true) !== false;
        const wahl = await this._menue('Mediaplayer', [
            ['hochladen', 'Dateien hinzufügen', 'Musik, Videos und osu!-Maps (.osz) – auch per Ziehen'],
            ['zufall', `Zufällige Wiedergabe: ${an(zufall)}`],
            ['video', `Videos im Hintergrund: ${an(video)}`, 'Video-Titel, Cover- und Beatmap-Videos'],
            ['viz', `Visualizer: ${an(viz)}`],
            ['osu', 'osu! spielen', 'Songauswahl mit Controller-Steuerung'],
            ['browser', 'osu!-Beatmaps suchen', 'Im Browser (astrie://osu)']
        ]);
        if (!ctx?.aktuell() || !wahl) return;
        if (wahl === 'hochladen') return this.ANSICHTEN.mediaplayer.hochladen.call(this, ctx);
        if (wahl === 'zufall') { ns?.setSetting?.('mediaplayerShuffle', !zufall); document.querySelector('[data-player-shuffle]')?.setAttribute('aria-pressed', String(!zufall)); }
        if (wahl === 'video') { ns?.setSetting?.('tvMpVideo', !video); this.ANSICHTEN.mediaplayer._videoWeg.call(this, ctx); }
        if (wahl === 'viz') ns?.setSetting?.('tvMpVisualizer', !viz);
        if (wahl === 'osu') return this.oeffnen('osu');
        if (wahl === 'browser') { this.schliessen(true); return window.openBrowser?.('astrie://osu'); }
        ctx.root.classList.toggle('ohne-viz', ns?.getSetting?.('tvMpVisualizer', true) === false);
        if (mp) ctx.zeigen?.();
    },

    // ---- Video (wie die Orbit-Bühne): der Titel selbst, ein Cover-Video oder das Video der Beatmap
    _videoQuelle(track) {
        if (!track || window.Nutzerspeicher?.getSetting?.('tvMpVideo', true) === false) return null;
        if (track.type === 'video') return { haupt: true, schluessel: `${track.id}:haupt` };
        const files = track.files || [];
        const name = a => (a.name || '').split('/').pop().toLowerCase();
        if (track.type === 'osu') {
            const gesucht = track.beatmap?.videoFilename?.split('/').pop().toLowerCase();
            const asset = gesucht && files.find(a => name(a) === gesucht);
            return asset ? { asset, versatz: (track.beatmap.videoOffset || 0) / 1000, schluessel: `${track.id}:${asset.name}` } : null;
        }
        const asset = files.find(a => /\.(mp4|webm|mov|m4v|ogv)$/i.test(a.name || ''));
        return asset ? { asset, versatz: 0, schleife: true, schluessel: `${track.id}:${asset.name}` } : null;
    },

    _video(ctx, track) {
        const A = this.ANSICHTEN.mediaplayer;
        const mp = window.Mediaplayer;
        const quelle = A._videoQuelle(track);
        const schluessel = quelle?.schluessel || '';
        if (schluessel === (ctx._videoFuer || '')) return;
        A._videoWeg.call(this, ctx);
        if (!quelle || !mp) return;
        ctx._videoFuer = schluessel;
        let video;
        if (quelle.haupt) {
            video = mp.audio; // das Wiedergabe-Element selbst: immer synchron, nur einmal dekodiert
            ctx._hauptVideo = true;
        } else {
            video = this._el('video');
            video.muted = true;
            video.playsInline = true;
            video.preload = 'auto';
            video.loop = Boolean(quelle.schleife);
            video.src = mp.assetUrl(track, quelle.asset);
            ctx._videoVersatz = quelle.versatz;
        }
        video.classList.add('Tv-mp-video');
        video.hidden = false;
        ctx.videoBox.append(video);
        ctx.video = video;
        ctx.root.classList.add('mit-video');
    },

    _videoWeg(ctx) {
        const video = ctx.video;
        ctx.video = null;
        ctx._videoFuer = '';
        ctx.root.classList.remove('mit-video', 'ist-kino');
        if (!video) return;
        video.classList.remove('Tv-mp-video');
        if (ctx._hauptVideo) {
            video.hidden = true;
            document.body.append(video);
        } else {
            video.pause();
            video.removeAttribute('src');
            video.load();
            video.remove();
        }
        ctx._hauptVideo = false;
    },

    /** Cover- und Beatmap-Videos laufen stumm mit der Musik mit. */
    _videoSync(ctx, audio) {
        const video = ctx.video;
        if (!video || ctx._hauptVideo) return;
        const soll = audio.currentTime - (ctx._videoVersatz || 0);
        if (soll < 0 || audio.paused) {
            if (!video.paused) video.pause();
            if (soll < 0) return;
        }
        const dauer = video.duration;
        const ziel = video.loop && dauer ? soll % dauer : soll;
        if (video.readyState >= 1 && (!dauer || ziel < dauer) && Math.abs(video.currentTime - ziel) > (audio.paused ? 0.05 : 0.3)) {
            try { video.currentTime = ziel; } catch { /* egal */ }
        }
        if (!audio.paused && video.paused && (!dauer || ziel < dauer)) video.play().catch(() => {});
    },

    stick(x, y, dt, ctx) {
        ctx.wach?.();
        if (Math.abs(y) < 0.4) return true;
        ctx._lautRest = (ctx._lautRest || 0) - y * dt * 0.06;
        const schritt = Math.trunc(ctx._lautRest);
        if (!schritt) return true;
        ctx._lautRest -= schritt;
        const jetzt = window.Nutzerspeicher?.audioSetting?.('musicVolume') ?? 60;
        window.TVModus?._lautSetzen?.(Math.max(0, Math.min(100, jetzt + schritt)));
        ctx.lautZeigen?.();
        return true;
    }
};

// ==================================================================== Datein
TVAnsichten.ANSICHTEN.datein = {
    titel: 'Datein',
    icon: TVAnsichten.T('folder'),
    farbe: 'b2',
    TABS: [['zuletzt', 'Zuletzt'], ['image', 'Bilder'], ['video', 'Videos'], ['audio', 'Musik'], ['model', '3D'], ['osu', 'osu!'], ['dokumente', 'Dokumente'], ['papierkorb', 'Papierkorb']],

    async bauen(ctx) {
        if (!window.Dateinmanager) await window.AstrieRuntime?.loadScripts?.(['/JavaScript/Apps/Dateimanager.js']);
        const DM = window.Dateinmanager;
        if (!DM) throw new Error('Der Dateimanager ist nicht geladen.');
        ctx.tab = ctx.tab || 'zuletzt';
        ctx.sort = ctx.sort || 'neu';
        ctx.urls = new Map();
        this._ablage(ctx, 'Bilder, Videos, Musik, Dokumente – alles landet in deinen Dateien', dateien => this.ANSICHTEN.datein._hochladen.call(this, ctx, dateien));
        ctx.weg(() => ctx.urls.forEach(url => URL.revokeObjectURL(url)));
        ctx.suche = '';
        await this.ANSICHTEN.datein._laden.call(this, ctx);
    },

    async _laden(ctx) {
        const DM = window.Dateinmanager;
        const alle = (await DM.allEntries()).filter(e => e.accountId === DM.accountId());
        if (!ctx.aktuell()) return;
        if (!DM.root?.isConnected) DM.entries = alle; // für Ordner-Geschwister beim Öffnen (.gltf, .osu …)
        ctx.alle = alle.filter(e => e.kind === 'file');
        const belegt = ctx.alle.filter(e => !e.trashedAt).reduce((s, e) => s + (e.size || 0), 0);
        ctx.unter(`${DM.accountName()} · ${ctx.alle.filter(e => !e.trashedAt).length} Dateien · ${DM.formatSize(belegt)}`);
        this.ANSICHTEN.datein._zeigen.call(this, ctx);
    },

    _liste(ctx) {
        const DM = window.Dateinmanager;
        const tab = ctx.tab;
        const text = ctx.suche.toLocaleLowerCase((window.Sprache?.locale || 'de-DE'));
        return ctx.alle
            .filter(e => (tab === 'papierkorb' ? e.trashedAt : !e.trashedAt))
            .filter(e => {
                if (tab === 'zuletzt' || tab === 'papierkorb') return true;
                const typ = DM.fileType(e);
                if (tab === 'dokumente') return ['text', 'code', 'pdf', 'generic'].includes(typ);
                return typ === tab;
            })
            .filter(e => !text || e.name.toLocaleLowerCase((window.Sprache?.locale || 'de-DE')).includes(text))
            .sort(ctx.sort === 'name' ? (a, b) => a.name.localeCompare(b.name, 'de', { numeric: true })
                : ctx.sort === 'groesse' ? (a, b) => (b.size || 0) - (a.size || 0)
                    : (a, b) => (b.modifiedAt || 0) - (a.modifiedAt || 0));
    },

    _zeigen(ctx, fokusId = null) {
        const A = this.ANSICHTEN.datein;
        const kopfzeile = this._el('div', 'Tv-a-zeile');
        kopfzeile.append(this._tabs(ctx, A.TABS, ctx.tab, id => { ctx.tab = id; A._zeigen.call(this, ctx); this.fokusStart(); }));
        const suche = this._el('input', 'Tv-a-suche');
        suche.type = 'search';
        suche.placeholder = 'Suchen …';
        suche.setAttribute('aria-label', 'Dateien suchen');
        suche.value = ctx.suche;
        suche.tabIndex = -1;
        suche.addEventListener('input', () => { ctx.suche = suche.value; A._raster.call(this, ctx); });
        ctx.sucheEl = suche;
        const hoch = this._knopf('Tv-a-pille Tv-a-pille-klein', '↑ Hochladen', () => A.hochladen.call(this, ctx));
        ctx.hochKnopf = hoch;
        const mehr = this._knopf('Tv-a-pille Tv-a-pille-klein', '⋯ Optionen', () => A.optionen.call(this, ctx));
        kopfzeile.append(suche, hoch, mehr);

        ctx.raster = this._el('div', 'Tv-df-raster');
        ctx.detail = this._el('aside', 'Tv-df-detail');
        const koerper = this._el('div', 'Tv-df-koerper');
        koerper.append(ctx.raster, ctx.detail);
        ctx.inhalt.replaceChildren(kopfzeile, koerper);
        ctx.an(ctx.raster, 'astrie-fokus', event => {
            const karte = event.target.closest('[data-datei]');
            if (karte) A._detail.call(this, ctx, ctx.alle.find(e => e.id === karte.dataset.datei));
        });
        A._raster.call(this, ctx, fokusId);
        ctx.hinweise([['A', 'Öffnen'], ['X', 'Optionen'], ['Y', 'Suchen'], ['B', 'Zurück']], `${A.TABS.find(t => t[0] === ctx.tab)[1]}`);
    },

    _raster(ctx, fokusId = null) {
        const DM = window.Dateinmanager;
        const A = this.ANSICHTEN.datein;
        const liste = A._liste.call(this, ctx);
        const farben = { audio: 'b2', video: 'b3', osu: 'b4', model: 'b1', text: 'b7', code: 'b7', pdf: 'b5', generic: 'b7', image: 'b8' };
        ctx.raster.replaceChildren(...liste.map((e, i) => {
            const typ = DM.fileType(e);
            const karte = this._knopf(`Tv-df-karte${i === 0 ? ' Ct-start' : ''}`, null, () => A._oeffnen.call(this, ctx, e));
            karte.dataset.datei = e.id;
            const bild = this._el('span', `Tv-df-bild ${typ === 'image' ? '' : farben[typ] || 'b7'}`);
            if (typ === 'image' && e.blob) {
                if (!ctx.urls.has(e.id)) ctx.urls.set(e.id, URL.createObjectURL(e.blob));
                bild.style.backgroundImage = this._bildUrl(ctx.urls.get(e.id));
            } else {
                bild.append(this._img(DM.fileIcon(e)));
            }
            const name = this._el('span', 'Tv-df-name');
            name.append(this._el('b', null, e.name), this._el('small', null, `${A._typName(typ)} · ${DM.formatSize(e.size)}`));
            karte.append(bild, name);
            return karte;
        }));
        if (!liste.length) {
            const leer = this._el('div', 'Tv-a-leer');
            leer.append(this._el('b', null, ctx.suche ? 'Nichts gefunden' : ctx.tab === 'papierkorb' ? 'Der Papierkorb ist leer' : 'Hier ist noch nichts'),
                this._el('span', null, ctx.suche ? `Keine Datei passt zu „${ctx.suche}“.` : 'Lade Dateien mit „Hochladen“ hoch – oder zieh sie einfach hierher.'));
            if (!ctx.suche && ctx.tab !== 'papierkorb') leer.append(this._knopf('Tv-a-knopf Ct-start', '↑ Hochladen', () => A.hochladen.call(this, ctx)));
            ctx.raster.append(leer);
        }
        // Leere Liste: der Fokus startet auf „Hochladen“ (bzw. dem Knopf in der Mitte)
        ctx.hochKnopf?.classList.toggle('Ct-start', !liste.length && !ctx.raster.querySelector('.Ct-start'));
        const ziel = (fokusId && ctx.raster.querySelector(`[data-datei="${CSS.escape(fokusId)}"]`)) || ctx.raster.querySelector('[data-datei]');
        A._detail.call(this, ctx, ziel ? ctx.alle.find(e => e.id === ziel.dataset.datei) : null);
        if (fokusId && ziel) requestAnimationFrame(() => window.Controller?.fokussieren?.(ziel));
    },

    _typName(typ) {
        return { audio: 'Audio', video: 'Video', osu: 'Beatmap', model: '3D-Modell', text: 'Text', code: 'Code', pdf: 'PDF', image: 'Bild', generic: 'Datei' }[typ] || 'Datei';
    },

    _detail(ctx, e) {
        const DM = window.Dateinmanager;
        const A = this.ANSICHTEN.datein;
        ctx.gewaehlt = e || null;
        if (!e) { ctx.detail.replaceChildren(); ctx.detail.hidden = true; return; }
        ctx.detail.hidden = false;
        const typ = DM.fileType(e);
        const vor = this._el('div', 'Tv-df-vor');
        if (typ === 'image' && ctx.urls.get(e.id)) vor.style.backgroundImage = this._bildUrl(ctx.urls.get(e.id));
        else vor.append(this._img(DM.fileIcon(e)));
        const wann = e.modifiedAt ? new Date(e.modifiedAt).toLocaleString((window.Sprache?.locale || 'de-DE'), { dateStyle: 'medium', timeStyle: 'short' }) : '';
        const aktionen = this._el('div', 'Tv-df-aktionen');
        const aktion = (text, fn, klasse = '') => aktionen.appendChild(this._knopf(`Tv-df-aktion ${klasse}`.trim(), text, fn));
        if (e.trashedAt) {
            aktion('Wiederherstellen', async () => { await DM.restore(e); await A._laden.call(this, ctx); }, 'ist-haupt');
            aktion('Endgültig löschen', async () => { await DM.deletePermanently(e); await A._laden.call(this, ctx); }, 'ist-gefahr');
        } else {
            aktion(typ === 'audio' || typ === 'video' || typ === 'osu' ? '▶ Abspielen' : 'Öffnen', () => A._oeffnen.call(this, ctx, e), 'ist-haupt');
            if ((typ === 'image' || typ === 'video') && e.blob) {
                aktion('Als Hintergrund', async () => {
                    const datei = new File([e.blob], e.name, { type: e.mime || e.blob.type });
                    await window.Nutzerspeicher?.speichereDateiAlsHintergrund?.(datei, typ === 'video' ? 'video' : 'static', ok => {
                        window.Popup?.toast?.(ok ? `„${e.name}“ ist jetzt dein Hintergrund.` : 'Das hat nicht geklappt.', { title: 'Hintergrund', type: ok ? 'success' : 'error' });
                    });
                });
            }
            aktion('In den Papierkorb', async () => { await DM.trashEntry(e); await A._laden.call(this, ctx); }, 'ist-gefahr');
        }
        ctx.detail.replaceChildren(vor, this._el('b', null, e.name), this._el('small', null, [A._typName(typ), DM.formatSize(e.size), wann].filter(Boolean).join(' · ')), aktionen);
    },

    async _oeffnen(ctx, e) {
        if (!e || e.trashedAt) return;
        await window.Dateinmanager.openFile(e);
    },

    taste(name, ctx) {
        const A = this.ANSICHTEN.datein;
        if (!ctx?.raster) return false;
        if (name === 'LB' || name === 'RB') {
            ctx.tab = this._tabSchritt(A.TABS, ctx.tab, name === 'RB' ? 1 : -1);
            A._zeigen.call(this, ctx);
            this.fokusStart();
            this._ton('default-select');
            return true;
        }
        if (name === 'X') { A.optionen.call(this, ctx); return true; }
        if (name === 'Y') { window.TVTastatur?.oeffnen?.(ctx.sucheEl, { titel: 'Dateien suchen' }); return true; }
        return false;
    },

    SORTIERUNG: { neu: 'Neueste zuerst', name: 'Name (A–Z)', groesse: 'Größte zuerst' },

    async optionen(ctx) {
        const A = this.ANSICHTEN.datein;
        const e = ctx.gewaehlt;
        const reihe = Object.keys(A.SORTIERUNG);
        const naechste = reihe[(reihe.indexOf(ctx.sort) + 1) % reihe.length];
        const wahl = await this._menue('Datein', [
            ['hochladen', 'Dateien hochladen', 'Bilder, Videos, Musik, Dokumente – auch per Ziehen'],
            ['sortieren', `Sortieren: ${A.SORTIERUNG[ctx.sort]}`, `Weiter mit „${A.SORTIERUNG[naechste]}“`],
            ...(e ? [['aktionen', `Aktionen für „${e.name.length > 32 ? `${e.name.slice(0, 30)}…` : e.name}“`, 'Öffnen, als Hintergrund, Papierkorb']] : []),
            ['desktop', 'Dateimanager am Desktop', 'Ordner, Umbenennen, Privat-Schloss – beendet den TV-Modus']
        ]);
        if (!ctx?.aktuell() || !wahl) return;
        if (wahl === 'hochladen') return A.hochladen.call(this, ctx);
        if (wahl === 'sortieren') { ctx.sort = naechste; A._raster.call(this, ctx); this.fokusStart(); return; }
        if (wahl === 'aktionen') {
            const ziel = ctx.detail.querySelector('.Tv-df-aktion');
            if (ziel) window.setTimeout(() => window.Controller?.fokussieren?.(ziel), 200);
            return;
        }
        if (wahl === 'desktop') { window.TVModus?.beenden?.(); window.openDateinWindow?.(); }
    },

    async hochladen(ctx) {
        const dateien = await this._dateienWaehlen('*/*', 'Dateien hochladen');
        if (dateien.length) await this.ANSICHTEN.datein._hochladen.call(this, ctx, dateien);
    },

    /** Hochladen ohne offenes Datein-Fenster: jede Datei in den passenden Standardordner (Bilder, Videos …). */
    async _hochladen(ctx, dateien) {
        const DM = window.Dateinmanager;
        if (!DM || !dateien.length) return;
        ctx.root.classList.add('ist-laedt');
        try {
            await DM.ensureDefaultFolders();
            const alle = (await DM.allEntries()).filter(e => e.accountId === DM.accountId());
            const ordner = name => alle.find(e => e.kind === 'folder' && e.parentId === null && !e.trashedAt && e.name === name)?.id ?? null;
            const ziel = { image: 'Bilder', video: 'Videos', audio: 'Audio', osu: 'Audio', text: 'Dokumente', code: 'Dokumente', pdf: 'Dokumente' };
            let fertig = 0;
            let letzte = null;
            for (const datei of dateien) {
                const typ = DM.fileType({ name: datei.name, mime: datei.type });
                const parentId = ordner(ziel[typ] || 'Downloads');
                let name = DM.cleanName(datei.name) || 'Datei';
                const belegt = n => alle.some(e => e.parentId === parentId && !e.trashedAt && e.name.toLocaleLowerCase('de') === n.toLocaleLowerCase('de'));
                if (belegt(name)) {
                    const punkt = name.lastIndexOf('.');
                    const [stamm, endung] = punkt > 0 ? [name.slice(0, punkt), name.slice(punkt)] : [name, ''];
                    let i = 2;
                    while (belegt(`${stamm} (${i})${endung}`)) i++;
                    name = `${stamm} (${i})${endung}`;
                }
                const eintrag = { id: DM.id(), accountId: DM.accountId(), parentId, name, kind: 'file', mime: datei.type || 'application/octet-stream', size: datei.size, blob: datei, modifiedAt: Date.now(), trashedAt: null };
                await DM.write(eintrag);
                alle.push(eintrag);
                letzte = eintrag;
                fertig++;
            }
            window.Popup?.toast?.(`${fertig} ${fertig === 1 ? 'Datei' : 'Dateien'} hochgeladen.`, { title: 'Datein', type: 'success' });
            if (!ctx.aktuell()) return;
            ctx.tab = 'zuletzt';
            ctx.suche = '';
            await this.ANSICHTEN.datein._laden.call(this, ctx);
            if (letzte) this.ANSICHTEN.datein._raster.call(this, ctx, letzte.id);
        } catch (error) {
            console.error('[TV-Ansichten] Hochladen fehlgeschlagen:', error);
            window.Popup?.alert?.(`Hochladen fehlgeschlagen. ${error.message || ''}`, { title: 'Datein', type: 'error' });
        } finally {
            ctx.root.classList.remove('ist-laedt');
        }
    },

    zurueck(ctx) {
        // Aus den Aktionen erst zurück zur Karte
        if (ctx?.detail?.contains(document.activeElement) && ctx.gewaehlt) {
            const karte = ctx.raster.querySelector(`[data-datei="${CSS.escape(ctx.gewaehlt.id)}"]`);
            if (karte) { window.Controller?.fokussieren?.(karte); return true; }
        }
        if (ctx?.suche) { ctx.suche = ''; ctx.sucheEl.value = ''; this.ANSICHTEN.datein._raster.call(this, ctx); this.fokusStart(); return true; }
        return false;
    }
};

// ==================================================================== Erfolge
TVAnsichten.ANSICHTEN.erfolge = {
    titel: 'Erfolge',
    icon: TVAnsichten.T('trophy'),
    farbe: 'b5',
    SYMBOLE: { Besuche: '👋', Aktivität: '⚡', Zeit: '⏱', Musik: '🎵', osu: '🎯', 'osu!': '🎯', Desktop: '🖥', Dateien: '📁', Mods: '🧩', Erkunden: '🧭', Konto: '👤' },

    async bauen(ctx) {
        const S = window.UserStatus;
        if (!S) throw new Error('Erfolge sind nicht geladen.');
        ctx.filter = ctx.filter || 'alle';
        const kategorien = [...new Set(S.achievementDefinitions.map(d => d.category).filter(Boolean))];
        ctx.tabs = [['alle', 'Alle'], ['frei', 'Freigeschaltet'], ['offen', 'Offen'], ...kategorien.map(k => [`k:${k}`, k])];
        this.ANSICHTEN.erfolge._zeigen.call(this, ctx);
        const ab = S.subscribe?.(() => { if (ctx.aktuell()) this.ANSICHTEN.erfolge._zeigen.call(this, ctx, document.activeElement?.dataset?.erfolg); });
        if (typeof ab === 'function') ctx.weg(ab);
    },

    _daten() {
        const S = window.UserStatus;
        const data = S.data || {};
        return S.achievementDefinitions.map(d => {
            const wann = data.achievements?.[d.id];
            let fortschritt = null;
            try { fortschritt = d.progress?.(data, S) || null; } catch { fortschritt = null; }
            const anteil = fortschritt?.target ? Math.max(0, Math.min(1, fortschritt.current / fortschritt.target)) : 0;
            const eintrag = { ...d, frei: Boolean(wann), wann: typeof wann === 'number' ? wann : null, fortschritt, anteil: wann ? 1 : anteil };
            // Geheime Erfolge verraten sich erst, wenn man sie hat
            if (d.category === 'Geheim' && !wann) Object.assign(eintrag, { title: '???', description: 'Ein geheimer Erfolg – finde ihn selbst!', fortschritt: null, anteil: 0, geheim: true });
            return eintrag;
        });
    },

    _zeigen(ctx, fokusId = null) {
        const A = this.ANSICHTEN.erfolge;
        const alle = A._daten.call(this);
        const frei = alle.filter(e => e.frei).length;
        ctx.unter(`${frei} von ${alle.length} freigeschaltet`);
        const f = ctx.filter;
        const liste = alle.filter(e => f === 'alle' || (f === 'frei' ? e.frei : f === 'offen' ? !e.frei : e.category === f.slice(2)));

        const links = this._el('div', 'Tv-er-links');
        const ring = this._el('div', 'Tv-er-ring');
        ring.style.setProperty('--anteil', `${alle.length ? frei / alle.length * 100 : 0}%`);
        const ringInnen = this._el('div');
        ringInnen.append(this._el('b', null, String(frei)), this._el('small', null, `von ${alle.length}`));
        ring.append(ringInnen);
        ctx.erDetail = this._el('div', 'Tv-er-detail');
        links.append(ring, ctx.erDetail);

        const rechts = this._el('div', 'Tv-er-rechts');
        rechts.append(this._tabs(ctx, ctx.tabs, f, id => { ctx.filter = id; A._zeigen.call(this, ctx); this.fokusStart(); }));
        const raster = this._el('div', 'Tv-er-raster');
        liste.forEach((e, i) => {
            const k = this._knopf(`Tv-er-k${e.frei ? '' : ' ist-zu'}${i === 0 ? ' Ct-start' : ''}`, null, () => A._detail.call(this, ctx, e));
            k.dataset.erfolg = e.id;
            const symbol = this._el('span', 'Tv-er-symbol', e.frei ? (A.SYMBOLE[e.category] || '🏆') : '🔒');
            const text = this._el('span', 'Tv-er-text');
            text.append(this._el('b', null, e.title), this._el('small', null, e.description));
            k.append(symbol, text);
            if (!e.frei && e.fortschritt?.target > 1) {
                const bal = this._el('span', 'Tv-er-bal');
                const fill = this._el('i');
                fill.style.width = `${Math.round(e.anteil * 100)}%`;
                bal.append(fill);
                k.append(bal);
            }
            raster.append(k);
        });
        if (!liste.length) raster.append(this._el('p', 'Tv-a-leer', 'Hier ist noch nichts.'));
        ctx.an(raster, 'astrie-fokus', event => {
            const k = event.target.closest('[data-erfolg]');
            if (k) A._detail.call(this, ctx, alle.find(e => e.id === k.dataset.erfolg));
        });
        rechts.append(raster);
        ctx.inhalt.replaceChildren(links, rechts);

        // Ohne Fokus: der nächste fast geschaffte Erfolg
        const naechster = alle.filter(e => !e.frei && !e.geheim).sort((a, b) => b.anteil - a.anteil)[0];
        A._detail.call(this, ctx, naechster || null, true);
        if (fokusId) {
            const k = raster.querySelector(`[data-erfolg="${CSS.escape(fokusId)}"]`);
            if (k) requestAnimationFrame(() => window.Controller?.fokussieren?.(k));
        }
        ctx.hinweise([['LB/RB', 'Filter'], ['B', 'Zurück']], ctx.tabs.find(t => t[0] === f)?.[1] || '');
    },

    _detail(ctx, e, alsNaechster = false) {
        if (!ctx.erDetail) return;
        if (!e) { ctx.erDetail.replaceChildren(this._el('p', null, 'Alles geschafft! ✨')); return; }
        const teile = [];
        if (alsNaechster) teile.push(this._el('small', 'Tv-er-label', 'Als Nächstes'));
        teile.push(this._el('b', null, e.title), this._el('p', null, e.description));
        if (e.frei) teile.push(this._el('small', 'Tv-er-frei', e.wann ? `Freigeschaltet am ${new Date(e.wann).toLocaleDateString((window.Sprache?.locale || 'de-DE'), { dateStyle: 'long' })}` : 'Freigeschaltet'));
        else if (e.fortschritt?.target) {
            const bal = this._el('span', 'Tv-er-bal');
            const fill = this._el('i');
            fill.style.width = `${Math.round(e.anteil * 100)}%`;
            bal.append(fill);
            teile.push(bal, this._el('small', null, `${Math.min(e.fortschritt.current, e.fortschritt.target).toLocaleString((window.Sprache?.locale || 'de-DE'))} von ${e.fortschritt.target.toLocaleString((window.Sprache?.locale || 'de-DE'))}`));
        }
        ctx.erDetail.replaceChildren(...teile);
    },

    taste(name, ctx) {
        if (name !== 'LB' && name !== 'RB') return false;
        ctx.filter = this._tabSchritt(ctx.tabs, ctx.filter, name === 'RB' ? 1 : -1);
        this.ANSICHTEN.erfolge._zeigen.call(this, ctx);
        this.fokusStart();
        this._ton('default-select');
        return true;
    }
};

// ==================================================================== Mods
TVAnsichten.ANSICHTEN.mods = {
    titel: 'Mods',
    icon: TVAnsichten.T('local_library'),
    farbe: 'b6',
    TABS: [['entdecken', 'Entdecken'], ['installiert', 'Installiert'], ['updates', 'Updates']],

    async bauen(ctx, optionen) {
        if (!window.ModBibliothek) await window.AstrieRuntime?.loadScripts?.(['/JavaScript/Astrie framework/Mod_fenster.js']);
        await window.AstrieMods?.init?.();
        if (!ctx.aktuell()) return;
        ctx.tab = optionen.tab || 'entdecken';
        const A = this.ANSICHTEN.mods;
        let timer = 0;
        const neu = () => {
            window.clearTimeout(timer);
            timer = window.setTimeout(() => { if (ctx.aktuell()) A._zeigen.call(this, ctx, true); }, 250);
        };
        ctx.an(window, 'astrie-modb-aktualisiert', neu);
        ctx.an(window, 'astrie-mods-changed', neu);
        ctx.weg(() => window.clearTimeout(timer));
        A._zeigen.call(this, ctx);
        window.ModBibliothek?.tvLaden?.();
    },

    _status(repo) {
        const mods = window.AstrieMods;
        const d = repo.detail;
        const m = d?.manifest;
        const r = d?.release;
        const installiert = m?.id && mods?.mods.get(m.id);
        const aktuell = installiert && (installiert.paket.quelle?.tag === r?.tag || (!installiert.paket.quelle && installiert.paket.manifest.version === m.version));
        return { d, m, r, installiert, aktuell, installierbar: Boolean(r && m && !aktuell), update: Boolean(installiert && r && m && !aktuell) };
    },

    _zeigen(ctx, behalten = false) {
        const A = this.ANSICHTEN.mods;
        const B = window.ModBibliothek;
        const mods = window.AstrieMods;
        const fokusSchluessel = behalten ? document.activeElement?.dataset?.mod : null;
        const repos = B?.repos || [];
        const installiert = mods?.liste?.() || [];
        const updates = repos.filter(r => A._status(r).update);
        ctx.unter(`${installiert.length} installiert${updates.length ? ` · ${updates.length} ${updates.length === 1 ? 'Update' : 'Updates'}` : ''}`);
        const tabs = A.TABS.map(([id, text]) => [id, id === 'updates' && updates.length ? `${text} (${updates.length})` : text]);
        const teile = [this._tabs(ctx, tabs, ctx.tab, id => { ctx.tab = id; A._zeigen.call(this, ctx); this.fokusStart(); })];

        if (ctx.tab === 'installiert') {
            const raster = this._el('div', 'Tv-md-raster');
            installiert.forEach((eintrag, i) => {
                const { manifest } = eintrag.paket;
                const karte = this._knopf(`Tv-md-k${i === 0 ? ' Ct-start' : ''}`, null, () => mods.setAktiv(eintrag.id, !eintrag.paket.aktiv));
                karte.dataset.mod = `i:${eintrag.id}`;
                karte.setAttribute('role', 'switch');
                karte.setAttribute('aria-checked', String(Boolean(eintrag.paket.aktiv)));
                const kopf = this._el('span', 'Tv-md-top');
                kopf.append(A._cover.call(this, mods.coverUrl?.(eintrag.id), manifest.name), this._el('b', null, manifest.name), this._el('span', `Tv-md-schalter${eintrag.paket.aktiv ? ' ist-an' : ''}`));
                const tags = this._el('span', 'Tv-md-tags');
                [manifest.version, mods.SPRACHEN?.[manifest.sprache] || manifest.sprache].filter(Boolean).forEach(t => tags.append(this._el('span', null, t)));
                karte.append(kopf, this._el('small', null, eintrag.status || manifest.beschreibung || ''), tags);
                raster.append(karte);
            });
            if (!installiert.length) raster.append(A._leer.call(this, 'Noch keine Mods installiert', 'Unter „Entdecken“ findest du Mods von GitHub und GitLab.'));
            teile.push(raster);
            ctx.hinweise([['A', 'An / aus'], ['LB/RB', 'Bereich'], ['B', 'Zurück']], 'Mods laufen in Lua, Java, C# und C++');
        } else {
            const liste = ctx.tab === 'updates' ? updates : repos;
            if (ctx.tab === 'entdecken') {
                const held = liste.find(r => A._status(r).installierbar && !A._status(r).installiert) || liste.find(r => A._status(r).installierbar);
                if (held) teile.push(A._held.call(this, ctx, held));
            }
            const raster = this._el('div', 'Tv-md-raster');
            liste.forEach(repo => raster.append(A._karte.call(this, ctx, repo)));
            if (!liste.length) {
                raster.append(ctx.tab === 'updates'
                    ? A._leer.call(this, 'Alles aktuell ✓', 'Für deine Mods gibt es gerade keine Updates.')
                    : A._leer.call(this, B?._laedt ? 'Suche Mods …' : 'Keine Mods gefunden', B?._laedt ? 'GitHub und GitLab werden durchsucht.' : 'Repos mit dem Topic „astrieos-mod“ erscheinen hier.'));
            }
            if (!raster.querySelector('.Ct-start') && !teile.some(t => t.querySelector?.('.Ct-start'))) raster.querySelector('button')?.classList.add('Ct-start');
            teile.push(raster);
            ctx.hinweise([['A', 'Installieren'], ['LB/RB', 'Bereich'], ['B', 'Zurück']], 'Mods laufen in Lua, Java, C# und C++');
        }
        const scroll = this._el('div', 'Tv-md-scroll');
        scroll.append(...teile.slice(1));
        ctx.inhalt.replaceChildren(teile[0], scroll);
        if (fokusSchluessel) {
            const ziel = ctx.inhalt.querySelector(`[data-mod="${CSS.escape(fokusSchluessel)}"]`);
            if (ziel) window.Controller?.fokussieren?.(ziel);
            else this.fokusStart();
        }
    },

    _leer(titel, text) {
        const leer = this._el('div', 'Tv-a-leer');
        leer.append(this._el('b', null, titel), this._el('span', null, text));
        return leer;
    },

    _cover(url, name) {
        const cover = this._el('span', 'Tv-md-cover');
        let hash = 0;
        for (const z of String(name || '?')) hash = (hash * 31 + z.codePointAt(0)) | 0;
        cover.style.setProperty('--farbton', Math.abs(hash) % 360);
        cover.textContent = [...String(name || '?').trim()][0]?.toUpperCase() || '?';
        if (url) {
            const bild = this._img(url);
            bild.referrerPolicy = 'no-referrer';
            bild.addEventListener('error', () => bild.remove(), { once: true });
            cover.append(bild);
        }
        return cover;
    },

    _held(ctx, repo) {
        const A = this.ANSICHTEN.mods;
        const B = window.ModBibliothek;
        const { m, r } = A._status(repo);
        const held = this._el('section', 'Tv-md-held');
        const text = this._el('div', 'Tv-md-held-text');
        text.append(this._el('small', null, 'MOD-TIPP'), this._el('h2', null, m?.name || repo.name), this._el('p', null, m?.beschreibung || repo.beschreibung || ''));
        const knopf = this._knopf('Tv-a-knopf Ct-start', `Installieren${r ? ` · ${r.tag}` : ''}`, () => A._installieren.call(this, ctx, repo, knopf));
        knopf.dataset.mod = `h:${repo.schluessel}`;
        text.append(knopf);
        held.append(text, A._cover.call(this, repo.detail ? B._coverUrl(repo) : repo.avatar, m?.name || repo.name));
        return held;
    },

    _karte(ctx, repo) {
        const A = this.ANSICHTEN.mods;
        const B = window.ModBibliothek;
        const mods = window.AstrieMods;
        const s = A._status(repo);
        const name = s.m?.name || repo.name;
        const karte = this._knopf('Tv-md-k', null, () => A._installieren.call(this, ctx, repo, karte));
        karte.dataset.mod = `r:${repo.schluessel}`;
        const kopf = this._el('span', 'Tv-md-top');
        kopf.append(A._cover.call(this, repo.detail ? B._coverUrl(repo) : repo.avatar, name), this._el('b', null, name));
        const tags = this._el('span', 'Tv-md-tags');
        if (s.aktuell) tags.append(this._el('span', 'ist-ok', '✓ Installiert'));
        else if (s.update) tags.append(this._el('span', 'ist-update', `Update ${s.r.tag}`));
        else if (!repo.detail) tags.append(this._el('span', null, 'Prüfe …'));
        else if (!s.r) tags.append(this._el('span', null, 'Kein Release'));
        if (s.m?.sprache) tags.append(this._el('span', null, mods?.SPRACHEN?.[s.m.sprache] || s.m.sprache));
        B._kategorien(repo).slice(0, 2).forEach(k => tags.append(this._el('span', null, B.KATEGORIEN[k] || k)));
        karte.append(kopf, this._el('small', null, s.m?.beschreibung || repo.beschreibung || `${repo.autor || ''}`), tags);
        return karte;
    },

    async _installieren(ctx, repo, knopf) {
        const A = this.ANSICHTEN.mods;
        const B = window.ModBibliothek;
        const s = A._status(repo);
        const name = s.m?.name || repo.name;
        if (s.aktuell) return window.Popup?.toast?.(`„${name}“ ist schon installiert.`, { title: 'Mods' });
        if (!s.installierbar) return window.Popup?.alert?.(B._hinweis(repo) || 'Diese Mod hat noch kein Release zum Installieren.', { title: name });
        const erlaubnisse = s.m.erlaubnisse?.length ? `\n\nDarf: ${s.m.erlaubnisse.map(e => window.AstrieMods?.ERLAUBNISSE?.[e]?.name || e).join(', ')}` : '';
        const ok = await window.Popup?.confirm?.(`${s.m.beschreibung || repo.beschreibung || ''}${erlaubnisse}`.trim() || `„${name}“ installieren?`, {
            title: `${s.update ? 'Update' : 'Installieren'}: ${name} ${s.r.tag}`, confirmLabel: s.update ? 'Updaten' : 'Installieren'
        });
        if (!ok) return;
        await B.installieren(repo, knopf);
    },

    taste(name, ctx) {
        if (name !== 'LB' && name !== 'RB') return false;
        ctx.tab = this._tabSchritt(this.ANSICHTEN.mods.TABS, ctx.tab, name === 'RB' ? 1 : -1);
        this.ANSICHTEN.mods._zeigen.call(this, ctx);
        this.fokusStart();
        this._ton('default-select');
        return true;
    }
};

// ==================================================================== osu! Songauswahl
TVAnsichten.ANSICHTEN.osu = {
    titel: 'osu!',
    icon: TVAnsichten.W('file_osu.svg'),
    farbe: 'b4',
    hintergrund: false,

    async bauen(ctx) {
        ctx.root.prepend(this._el('div', 'Tv-os-hg'));
        const mp = await this._mpBereit();
        if (!ctx.aktuell()) return;
        const A = this.ANSICHTEN.osu;
        ctx.maps = (mp?.tracks || []).map((track, index) => ({ track, index })).filter(({ track }) => track.type === 'osu' && track.beatmap);
        ctx.unter(`Songauswahl · ${ctx.maps.length} ${ctx.maps.length === 1 ? 'Beatmap' : 'Beatmaps'}`);
        if (!ctx.maps.length) {
            const leer = this._el('div', 'Tv-a-leer');
            leer.append(this._el('b', null, 'Noch keine Beatmaps'), this._el('span', null, 'Im Browser unter astrie://osu findest du tausende – ein Knopf, und sie sind hier.'),
                this._knopf('Tv-a-knopf Ct-start', 'Beatmaps suchen', () => { this.schliessen(true); window.openBrowser?.('astrie://osu'); }));
            ctx.inhalt.replaceChildren(leer);
            ctx.hinweise([['A', 'Auswählen'], ['B', 'Zurück']]);
            return;
        }
        ctx.infoEl = this._el('div', 'Tv-os-info');
        ctx.listeEl = this._el('div', 'Tv-os-liste');
        const jetzt = mp.tracks[mp.currentIndex];
        ctx.maps.forEach(({ track, index }) => {
            const zeile = this._knopf(`Tv-os-z${track === jetzt || (!jetzt && index === ctx.maps[0].index) ? ' Ct-start' : ''}`, null, () => A.spielen.call(this, index));
            zeile.dataset.index = String(index);
            const bild = this._el('i');
            const c = this._cover(track);
            if (c) bild.style.backgroundImage = this._bildUrl(c);
            const text = this._el('span', 'Tv-os-text');
            text.append(this._el('b', null, track.title || track.beatmap.title || 'Beatmap'),
                this._el('small', null, [track.artist || track.beatmap.artist, track.beatmap.difficultyName && `[${track.beatmap.difficultyName}]`].filter(Boolean).join(' · ')));
            zeile.append(bild, text, this._el('span', 'Tv-os-cs', `AR ${Number(track.beatmap.approachRate ?? 5).toLocaleString((window.Sprache?.locale || 'de-DE'))}`));
            ctx.listeEl.append(zeile);
        });
        if (!ctx.listeEl.querySelector('.Ct-start')) ctx.listeEl.firstElementChild?.classList.add('Ct-start');
        ctx.an(ctx.listeEl, 'astrie-fokus', event => {
            const zeile = event.target.closest('[data-index]');
            if (!zeile) return;
            ctx.listeEl.querySelectorAll('.ist-gewaehlt').forEach(z => z.classList.remove('ist-gewaehlt'));
            zeile.classList.add('ist-gewaehlt');
            // Nur die Liste scrollen (scrollIntoView würde die ganze Ansicht mitziehen)
            requestAnimationFrame(() => {
                const liste = ctx.listeEl;
                const ziel = zeile.offsetTop - liste.clientHeight / 2 + zeile.offsetHeight / 2;
                liste.scrollTo({ top: Math.max(0, ziel), behavior: window.Animationen?.ruhig?.() ? 'auto' : 'smooth' });
            });
            A._info.call(this, ctx, Number(zeile.dataset.index));
        });
        ctx.inhalt.replaceChildren(ctx.infoEl, ctx.listeEl);
        A._info.call(this, ctx, Number(ctx.listeEl.querySelector('.Ct-start').dataset.index));
        A._hinweise.call(this, ctx);
    },

    _hinweise(ctx) {
        const auto = Boolean(window.Osu?.options?.().gameplay_autoplay_standard);
        ctx.hinweise([['A', 'Spielen'], ['Y', auto ? 'Autoplay: an' : 'Autoplay: aus'], ['X', 'Zufällig'], ['B', 'Zurück']], '▲ ▼ Beatmap');
    },

    _info(ctx, index) {
        const mp = window.Mediaplayer;
        const track = mp.tracks[index];
        const b = track?.beatmap;
        if (!b) return;
        const hg = ctx.root.querySelector('.Tv-os-hg');
        const c = this._cover(track);
        hg.style.backgroundImage = c ? this._bildUrl(c) : '';
        const objekte = b.hitObjects || [];
        const laenge = objekte.length ? (objekte[objekte.length - 1].endTime || objekte[objekte.length - 1].time) / 1000 : 0;
        const werte = this._el('div', 'Tv-os-werte');
        const wert = (zahl, text) => { const d = this._el('div'); d.append(this._el('b', null, zahl), this._el('small', null, text)); werte.append(d); };
        const bpm = this._bpm(b);
        wert(bpm ? String(bpm) : '–', 'BPM');
        wert(this._zeit(laenge), 'Länge');
        wert(`CS ${Number(b.circleSize ?? 5).toLocaleString((window.Sprache?.locale || 'de-DE'))}`, 'Kreisgröße');
        wert(`AR ${Number(b.approachRate ?? 5).toLocaleString((window.Sprache?.locale || 'de-DE'))}`, 'Annähern');
        const belegung = this._el('div', 'Tv-os-belegung');
        const tv = this._tv();
        const zeile = (taste, text) => { belegung.append(tv?._taste?.(taste) || this._el('span', null, taste), this._el('span', null, text)); };
        zeile('A', 'Klick 1');
        zeile('X', 'Klick 2');
        belegung.append(this._el('span', 'Tv-taste', 'L-Stick'), this._el('span', null, `Cursor · ${window.Controller?.symbol?.('RB') || 'RB'} halten = genauer`));
        zeile('B', 'Aufhören');
        const titel = this._el('h1', null, track.title || b.title || 'Beatmap');
        const unter = this._el('p', null, [track.artist || b.artist, b.creator && `gemappt von ${b.creator}`].filter(Boolean).join(' · '));
        const diff = this._el('span', 'Tv-os-diff', b.difficultyName || 'Normal');
        const modusText = b.mode === 0 ? '' : 'Nur osu!standard ist spielbar – diese Map läuft als Vorschau.';
        ctx.infoEl.replaceChildren(diff, titel, unter, werte, belegung, ...(modusText ? [this._el('p', 'Tv-os-hinweis', modusText)] : []));
    },

    /** Beatmap starten: Gameplay an, Mediaplayer groß, Controller-Cursor drüber. */
    async spielen(index) {
        const mp = await this._mpBereit();
        const Osu = window.Osu;
        if (!mp || !Osu) return;
        const optionen = { ...(window.Nutzerspeicher?.getSetting?.('osuOptions', {}) || {}) };
        if (!optionen.enabled || !optionen.gameplay_standard) {
            optionen.enabled = true;
            optionen.gameplay_standard = true;
            window.Nutzerspeicher?.setSetting?.('osuOptions', optionen);
            Osu.invalidateOptions?.();
        }
        this.schliessen(true);
        mp.select(index, true);
        await window.AstrieRuntime?.open?.('musikplayer');
        window.TVOsuSpiel?.starten?.();
    },

    taste(name, ctx) {
        if (!ctx.maps?.length) return false;
        if (name === 'Y') {
            const optionen = { ...(window.Nutzerspeicher?.getSetting?.('osuOptions', {}) || {}) };
            optionen.gameplay_autoplay_standard = !optionen.gameplay_autoplay_standard;
            window.Nutzerspeicher?.setSetting?.('osuOptions', optionen);
            window.Osu?.invalidateOptions?.();
            this.ANSICHTEN.osu._hinweise.call(this, ctx);
            this._ton('default-select');
            return true;
        }
        if (name === 'X') {
            const zeilen = [...ctx.listeEl.querySelectorAll('[data-index]')];
            const ziel = zeilen[Math.floor(Math.random() * zeilen.length)];
            if (ziel) window.Controller?.fokussieren?.(ziel);
            return true;
        }
        return false;
    }
};

// ==================================================================== App-Wechsler
TVAnsichten.ANSICHTEN.wechsler = {
    titel: 'Geöffnete Apps',
    icon: TVAnsichten.T('menu'),
    farbe: 'b8',

    bauen(ctx) {
        const A = this.ANSICHTEN.wechsler;
        A._zeigen.call(this, ctx);
        ctx.an(window, 'astrie-window-closed', () => { if (ctx.aktuell()) A._zeigen.call(this, ctx); });
    },

    _zeigen(ctx) {
        const wm = window.WindowManager;
        const fenster = Object.values(wm?.windows || {});
        const lied = window.Menue?._lied?.();
        ctx.unter(`${fenster.length} offen${lied ? ' · Musik läuft' : ''} · Home zweimal drücken`);
        const reihe = this._el('div', 'Tv-aw-reihe');
        const farbe = id => ({ datein: 'b2', browser: 'b3', musikplayer: 'b4', 'mod-bibliothek': 'b6', 'mod-loader': 'b1', trophy: 'b5', erfolgen: 'b5' }[id] || 'b7');
        const aktiv = wm?._activeId;
        fenster.forEach(win => {
            const karte = this._knopf(`Tv-aw-k${win.id === aktiv || (!aktiv && win === fenster[0]) ? ' Ct-start' : ''}`, null, () => {
                this.schliessen(true);
                if (!wm.windows[win.id]) return;
                wm.windows[win.id].minimized ? wm.restoreWindow(win.id) : wm.focusWindow(win.id);
                window.setTimeout(() => window.Controller?.bewegen?.('runter'), 350);
            });
            karte.dataset.fenster = win.id;
            const bild = this._el('span', `Tv-aw-bild ${farbe(win.id)}`);
            bild.append(this._img(win.icon || this.W('file_generic.svg')));
            const unten = this._el('span', 'Tv-aw-unten');
            unten.append(this._el('b', null, win.title || win.id), this._el('small', null, win.minimized ? 'minimiert' : 'offen'));
            karte.append(bild, unten);
            reihe.append(karte);
        });
        if (lied) {
            const karte = this._knopf(`Tv-aw-k${fenster.length ? '' : ' Ct-start'}`, null, () => this.oeffnen('mediaplayer'));
            const bild = this._el('span', 'Tv-aw-bild b4');
            if (lied.cover) bild.style.backgroundImage = this._bildUrl(lied.cover);
            else bild.append(this._img(this.T('music_note_2')));
            const unten = this._el('span', 'Tv-aw-unten');
            unten.append(this._el('b', null, lied.titel), this._el('small', null, lied.pause ? 'Musik · pausiert' : 'Musik · spielt'));
            karte.append(bild, unten);
            reihe.append(karte);
        }
        if (!reihe.childElementCount) {
            const leer = this._el('div', 'Tv-a-leer');
            leer.append(this._el('b', null, 'Keine Apps offen'), this._el('span', null, 'Alles aufgeräumt ✨'));
            reihe.append(leer);
        }
        const schnell = this._el('div', 'Tv-aw-schnell');
        schnell.append(
            this._knopf(`Tv-a-pille${reihe.querySelector('.Ct-start') ? '' : ' Ct-start'}`, 'Startseite', () => { this.schliessen(true); window.TVModus?.aktiv ? window.TVModus.startseiteZeigen() : null; }),
            ...(fenster.length ? [this._knopf('Tv-a-pille', 'Alle schließen', () => { Object.keys(wm.windows).forEach(id => wm.closeWindow(id)); })] : [])
        );
        ctx.inhalt.replaceChildren(reihe, schnell);
        ctx.hinweise([['A', 'Wechseln'], ['X', 'App schließen'], ['B', 'Zurück']], '◀ ▶ App wählen');
        this.fokusStart();
    },

    taste(name) {
        if (name === 'HOME_DOPPELT' || name === 'ANSICHT') { this.schliessen(); return true; }
        if (name !== 'X') return false;
        const id = document.activeElement?.closest?.('[data-fenster]')?.dataset.fenster;
        if (id) window.WindowManager?.closeWindow?.(id);
        return true;
    }
};

// ==================================================================== Ein / Aus
TVAnsichten.ANSICHTEN.einaus = {
    titel: 'Ein / Aus',
    kopf: false,

    bauen(ctx) {
        ctx.root.classList.add('ist-dialog');
        const konto = window.Menue?._konto?.() || { name: 'Gast!', bild: '/Res/Bild/Logo/AddText_07-03-07.27.32.png' };
        const s = window.Menue?._statistik?.();
        const box = this._el('div', 'Tv-ea-box');
        const namen = window.Controller?.namen?.() || [];
        box.append(this._img(konto.bild, 'Tv-ea-pfp'), this._el('h2', null, konto.name),
            this._el('p', null, [s ? `${window.Menue._dauer(s.heute)} heute` : '', namen[0] ? `${namen[0]} verbunden` : ''].filter(Boolean).join(' · ')));
        const P = {
            sperren: 'M18 8h-1V6A5 5 0 0 0 7 6v2H6a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V10a2 2 0 0 0-2-2m-6 9a2 2 0 1 1 0-4 2 2 0 0 1 0 4M9 8V6a3 3 0 0 1 6 0v2z',
            desktop: 'M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-6v2h3v2H7v-2h3v-2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2m0 2v10h16V6z',
            tv: 'M3 5h18a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1h-6v2H9v-2H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1m1 2v9h16V7z',
            konto: 'M12 12a4 4 0 1 1 0-8 4 4 0 0 1 0 8m0 2c4.4 0 8 1.8 8 4v2H4v-2c0-2.2 3.6-4 8-4',
            neu: 'M17.65 6.35A8 8 0 1 0 19.73 14h-2.08A6 6 0 1 1 12 6c1.66 0 3.14.69 4.22 1.78L13 11h7V4z'
        };
        const tv = window.TVModus;
        const opt = this._el('div', 'Tv-ea-opt');
        const option = (pfad, text, fn, start = false) => {
            const b = this._knopf(`Tv-ea-k${start ? ' Ct-start' : ''}`, null, () => { this.schliessen(true); fn(); });
            const rund = this._el('span', 'Tv-ea-rund');
            rund.append(this._svg(pfad));
            b.append(rund, this._el('span', null, text));
            opt.append(b);
        };
        option(P.sperren, 'Sperren', () => window.Menue?._sperren?.(), true);
        if (tv?.aktiv) option(P.desktop, 'Zum Desktop', () => tv.beenden());
        else option(P.tv, 'TV-Modus', () => tv?.starten?.());
        option(P.konto, 'Konto wechseln', () => window.Menue?._sperren?.(true));
        option(P.neu, 'Neu laden', () => window.location.reload());
        box.append(opt);
        ctx.inhalt.replaceChildren(box);
        ctx.hinweise([['A', 'Auswählen'], ['B', 'Abbrechen']], 'Home gedrückt halten');
    },

    taste(name) {
        if (name === 'HOME_HALTEN') { this.schliessen(); return true; }
        return false;
    }
};

// ==================================================================== Anpassen (TV-Modus nach eigenem Geschmack)
TVAnsichten.ANSICHTEN.anpassen = {
    titel: 'Anpassen',
    icon: TVAnsichten.E('palette'),
    farbe: 'b8',
    GROESSEN: [125, 140, 150, 165, 175, 200],

    bauen(ctx) {
        ctx.unter('TV-Modus nach deinem Geschmack · alles wirkt sofort');
        this.ANSICHTEN.anpassen._zeigen.call(this, ctx);
    },

    _zeigen(ctx, fokusSchluessel = null) {
        const A = this.ANSICHTEN.anpassen;
        const tv = window.TVModus;
        if (!tv) return;
        const wert = (name, standard) => tv.einstellung(name, standard);
        const zeile = (schluessel, titel, info, anzeige, { schritt = null, umschalten = null, an = null, farbe = null } = {}) => {
            const z = this._knopf('Tv-an-zeile', null, () => { (umschalten || (() => schritt?.(1)))(); A._zeigen.call(this, ctx, schluessel); });
            z.dataset.schluessel = schluessel;
            const text = this._el('span', 'Tv-an-text');
            text.append(this._el('b', null, titel), this._el('small', null, info));
            z.append(text);
            if (an !== null) {
                z.setAttribute('role', 'switch');
                z.setAttribute('aria-checked', String(an));
                z.append(this._el('span', `Tv-md-schalter${an ? ' ist-an' : ''}`));
            } else {
                const w = this._el('span', 'Tv-an-wert');
                if (farbe) { const punkt = this._el('i', 'Tv-an-punkt'); punkt.style.background = farbe; w.append(punkt); }
                w.append(this._el('span', null, anzeige));
                z.append(w);
                z.tvSchritt = richtung => { schritt(richtung); A._zeigen.call(this, ctx, schluessel); this._ton('default-select'); };
            }
            return z;
        };
        const reihum = (liste, jetzt, richtung) => liste[(liste.indexOf(jetzt) + richtung + liste.length) % liste.length];

        // ---- Aussehen
        const links = this._el('section', 'Tv-an-spalte');
        links.append(this._el('h2', 'Tv-titel', 'Aussehen'));
        const groesse = tv.groesse();
        const groessen = A.GROESSEN;
        const naechsteGroesse = r => {
            const i = groessen.findIndex(g => g >= groesse);
            const basis = i < 0 ? groessen.length - 1 : i;
            return groessen[Math.max(0, Math.min(groessen.length - 1, basis + r))];
        };
        links.append(
            zeile('groesse', 'Größe', 'Wie groß alles auf dem Fernseher ist', `${groesse} %`, { schritt: r => tv.setzen('tvGroesse', naechsteGroesse(r)) }),
            zeile('hintergrund', 'Hintergrund', 'Hinter Startseite und Apps', tv.HINTERGRUENDE[wert('tvHintergrund', 'desktop')] || tv.HINTERGRUENDE.desktop,
                { schritt: r => tv.setzen('tvHintergrund', reihum(Object.keys(tv.HINTERGRUENDE), wert('tvHintergrund', 'desktop'), r)) }),
            zeile('unschaerfe', 'Unschärfe', 'Wie weich der Hintergrund ist', (tv.UNSCHAERFE[wert('tvUnschaerfe', 'stark')] || tv.UNSCHAERFE.stark)[0],
                { schritt: r => tv.setzen('tvUnschaerfe', reihum(Object.keys(tv.UNSCHAERFE), wert('tvUnschaerfe', 'stark'), r)) }),
            zeile('akzent', 'Akzentfarbe', 'Fokus-Leuchten, Regler, Schalter – „Automatisch“ folgt Material You', (tv.AKZENTE[wert('tvAkzent', 'auto')] || tv.AKZENTE.auto)[0],
                { schritt: r => tv.setzen('tvAkzent', reihum(Object.keys(tv.AKZENTE), wert('tvAkzent', 'auto'), r)), farbe: 'var(--tv-akzent)' }),
            zeile('kiai', 'Kiai-Effekte', 'Sterne, Blitz und Leuchten in der Kiai-Zeit von osu!-Maps', '', { an: wert('tvKiai', true) !== false, umschalten: () => tv.setzen('tvKiai', wert('tvKiai', true) === false) }),
            zeile('kontrast', 'Hoher Kontrast', 'Dickere Ränder, kräftigere Schrift', '', { an: tv.kontrast(), umschalten: () => tv.setzen('tvKontrast', !tv.kontrast()) })
        );

        // ---- Startseite
        const rechts = this._el('section', 'Tv-an-spalte');
        rechts.append(this._el('h2', 'Tv-titel', 'Startseite'));
        const reihen = tv.reihen();
        const reiheSetzen = (name, an) => tv.setzen('tvReihen', { ...tv.reihen(), [name]: an });
        rechts.append(
            zeile('r-offen', '„Geöffnet“ zeigen', 'Minimierte Apps als Reihe', '', { an: reihen.offen, umschalten: () => reiheSetzen('offen', !reihen.offen) }),
            zeile('r-weiter', '„Weiterspielen“ zeigen', 'Laufende Musik und zuletzt geöffnete Dateien', '', { an: reihen.weiter, umschalten: () => reiheSetzen('weiter', !reihen.weiter) }),
            zeile('r-mods', '„Von deinen Mods“ zeigen', 'Symbole und Widgets deiner Mods', '', { an: reihen.mods, umschalten: () => reiheSetzen('mods', !reihen.mods) })
        );
        rechts.append(this._el('h2', 'Tv-titel Tv-an-unter', 'Apps · A zeigen/verstecken · ◀ ▶ verschieben'));
        const apps = tv.tvApps({ alle: true });
        const speichern = (ordnung, aus) => tv.setzen('tvApps', { ordnung, aus });
        apps.forEach((app, i) => {
            const z = this._knopf(`Tv-an-zeile Tv-an-app${app.versteckt ? ' ist-aus' : ''}`, null, () => {
                const aus = new Set(apps.filter(x => x.versteckt).map(x => x.id));
                aus.has(app.id) ? aus.delete(app.id) : aus.add(app.id);
                speichern(apps.map(x => x.id), [...aus]);
                A._zeigen.call(this, ctx, `app:${app.id}`);
            });
            z.dataset.schluessel = `app:${app.id}`;
            z.setAttribute('role', 'switch');
            z.setAttribute('aria-checked', String(!app.versteckt));
            const icon = this._el('span', `Tv-an-appic ${app.farbe || ''}`);
            icon.append(this._img(app.icon));
            const text = this._el('span', 'Tv-an-text');
            text.append(this._el('b', null, app.name), this._el('small', null, app.versteckt ? 'versteckt' : `Platz ${apps.filter(x => !x.versteckt).indexOf(app) + 1}`));
            z.append(this._el('span', 'Tv-an-pos', String(i + 1)), icon, text, this._el('span', `Tv-md-schalter${app.versteckt ? '' : ' ist-an'}`));
            z.tvSchritt = richtung => {
                const ziel = i + richtung;
                if (ziel < 0 || ziel >= apps.length) return;
                const ordnung = apps.map(x => x.id);
                [ordnung[i], ordnung[ziel]] = [ordnung[ziel], ordnung[i]];
                speichern(ordnung, apps.filter(x => x.versteckt).map(x => x.id));
                A._zeigen.call(this, ctx, `app:${app.id}`);
                this._ton('default-select');
            };
            rechts.append(z);
        });
        const zuruecksetzen = this._knopf('Tv-a-pille Tv-an-reset', 'Alles zurücksetzen', async () => {
            const ok = await window.Popup?.confirm?.('Größe, Hintergrund, Farben und die Apps der Startseite wieder wie am Anfang?', { title: 'Anpassen', confirmLabel: 'Zurücksetzen' });
            if (!ok) return;
            ['tvGroesse', 'tvHintergrund', 'tvUnschaerfe', 'tvAkzent', 'tvKiai', 'tvKontrast', 'tvApps', 'tvReihen'].forEach(n => window.Nutzerspeicher?.setSetting?.(n, undefined));
            tv.setzen('tvGroesse', 150);
            if (ctx.aktuell()) A._zeigen.call(this, ctx);
        });
        links.append(zuruecksetzen);

        const scrollLinks = links;
        ctx.inhalt.replaceChildren(scrollLinks, rechts);
        links.querySelector('.Tv-an-zeile')?.classList.add('Ct-start');
        if (fokusSchluessel) {
            const ziel = ctx.inhalt.querySelector(`[data-schluessel="${CSS.escape(fokusSchluessel)}"]`);
            if (ziel) window.Controller?.fokussieren?.(ziel);
        }
        ctx.hinweise([['A', 'Ändern'], ['B', 'Zurück']], '◀ ▶ Wert ändern / App verschieben');
    }
};

// ==================================================================== Wallpaper
/* Galerie: A wählt aus (beim laufenden lebendigen Wallpaper öffnet A die Einstellungen), X stellt jedes lebendige ein, Y zeigt nur den Hintergrund. */
TVAnsichten.ANSICHTEN.wallpaper = {
    titel: 'Wallpaper',
    icon: '/Res/Bild/Icon/EInstellungen/Hintergrund formaten/image_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
    farbe: 'b8',

    bauen(ctx) {
        const A = this.ANSICHTEN.wallpaper;
        const neu = () => { if (ctx.aktuell()) A._zeigen.call(this, ctx, document.activeElement?.dataset?.wallpaper); };
        ctx.an(window, 'astrie-web-wallpaper', neu);
        ctx.an(window, 'astrie-mods-changed', neu);
        A._zeigen.call(this, ctx);
    },

    _liste() {
        const N = window.Nutzerspeicher, live = window.WebWallpaper?.lauf, vonMod = [...(window.WebWallpaper?.mods.values() || [])].find(w => w.id === live?.id);
        const aktiv = vonMod?.id || N?.hintergrundLaden?.().wallpaperId;
        const liste = (N?.ladeWallpaperListe?.() || []).map(w => ({ id: w.id, name: String(w.name || 'Wallpaper'), art: w.web ? (w.web.szene ? 'Szene' : w.web.live2d ? 'Live2D' : 'Web') : w.type === 'video' ? 'Video' : w.type === 'live' ? 'Animiert' : 'Bild', bild: w.thumbnail || (w.type === 'video' ? '' : w.url), live: Boolean(w.web), fremd: Boolean(w.nurLokal), gewaehlt: !aktiv && w.isCurrent }));
        if (vonMod) liste.unshift({ id: vonMod.id, name: vonMod.name, art: 'Aus einer Mod', bild: vonMod.vorschau, live: true, fremd: true });
        return liste.map(w => ({ ...w, aktiv: w.id === aktiv || Boolean(w.gewaehlt) }));
    },

    _zeigen(ctx, fokusId = null) {
        const A = this.ANSICHTEN.wallpaper, N = window.Nutzerspeicher, liste = A._liste();
        ctx.wpListe = liste;
        ctx.unter(liste.find(w => w.aktiv)?.name || '');
        if (!liste.length) {
            const leer = this._el('div', 'Tv-a-leer');
            leer.append(this._el('b', null, 'Noch keine Wallpaper'), this._el('span', null, 'Importiere welche am Desktop: Einstellungen → Desktop.'));
            ctx.inhalt.replaceChildren(leer);
            ctx.hinweise([['B', 'Zurück']]);
            return;
        }
        const raster = this._el('div', 'Tv-df-raster Tv-wp-raster');
        for (const w of liste) {
            const k = this._knopf(`Tv-df-karte${w.aktiv ? ' ist-aktiv Ct-start' : ''}`, null, () => A._waehlen.call(this, ctx, w));
            k.dataset.wallpaper = w.id;
            const bild = this._el('span', 'Tv-df-bild b7'), name = this._el('span', 'Tv-df-name'), titel = this._el('b', null, w.name), unter = this._el('small');
            if (w.fremd) titel.translate = false;        // Titel gehören dem Ersteller
            unter.append(this._el('span', null, w.art));
            if (w.aktiv) unter.append(' · ', this._el('span', 'Tv-wp-an', 'Läuft gerade'));
            name.append(titel, unter);
            k.append(bild, name);
            raster.append(k);
            if (w.bild instanceof Blob) {
                const url = URL.createObjectURL(w.bild);
                ctx.weg(() => URL.revokeObjectURL(url));
                bild.style.backgroundImage = this._bildUrl(url);
            } else if (w.bild) Promise.resolve(N.resolveWallpaperUrl(w.bild)).then(url => { bild.style.backgroundImage = this._bildUrl(url); }).catch(() => {});
        }
        ctx.inhalt.replaceChildren(raster);
        const hinweise = w => ctx.hinweise([['A', w?.aktiv && w.live ? 'Einstellen' : 'Auswählen'], ...(w?.live && !w.aktiv ? [['X', 'Einstellen']] : []), ['Y', 'Vorschau'], ['B', 'Zurück']]);
        ctx.an(raster, 'astrie-fokus', event => hinweise(liste.find(w => w.id === event.target.closest('[data-wallpaper]')?.dataset.wallpaper)));
        hinweise(liste.find(w => w.aktiv));
        const ziel = fokusId && raster.querySelector(`[data-wallpaper="${CSS.escape(fokusId)}"]`);
        if (ziel && !window.WallpaperRegler?.offen()) window.Controller?.fokussieren?.(ziel);
    },

    async _waehlen(ctx, w) {
        if (w.aktiv) { if (w.live) window.WebWallpaper.regler(w.id); return; }
        this._ton('default-select');
        window.WebWallpaper?.freigeben(w.id);
        const ok = await window.Nutzerspeicher.setzeWallpaperAlsAktiv(w.id);
        if (!ok) window.Popup?.toast?.('Hintergrund konnte nicht geladen oder gespeichert werden.', { title: w.name, type: 'error' });
        if (ctx.aktuell()) this.ANSICHTEN.wallpaper._zeigen.call(this, ctx, w.id);
    },

    taste(name, ctx) {
        if (name === 'Y') { window.UiRuhe?.vorschau(); return true; }
        if (name !== 'X') return false;
        const w = ctx.wpListe?.find(x => x.id === document.activeElement?.dataset?.wallpaper);
        if (w?.live) window.WebWallpaper.regler(w.id);
        return true;
    }
};

// ==================================================================== osu! mit dem Controller spielen
/* Ein Cursor über dem Mediaplayer-Cover: linker Stick bewegt ihn, A/X klicken wie Z/X auf der Tastatur
 * (echte pointerdown/pointerup an der Stelle, die Beatmap merkt keinen Unterschied). B hört auf. */
const TVOsuSpiel = {
    aktiv: false,
    el: null,
    x: 0.5,
    y: 0.5,
    genau: false,

    starten() {
        if (this.aktiv) return;
        this.aktiv = true;
        this.el = document.createElement('div');
        this.el.className = 'Tv-osu-cursor';
        this.el.setAttribute('aria-hidden', 'true');
        this.leiste = document.createElement('div');
        this.leiste.className = 'Tv-osu-leiste';
        const tv = window.TVModus;
        const hinweise = tv?._hinweise?.([['A', 'Klick 1'], ['X', 'Klick 2'], ['START', 'Pause'], ['B', 'Aufhören']], `osu! mit dem Controller · ${window.Controller?.symbol?.('RB') || 'RB'} halten = genauer`);
        if (hinweise) this.leiste.append(hinweise);
        document.body.append(this.el, this.leiste);
        document.documentElement.classList.add('tv-osu-spielt');
        const r = this._flaeche();
        this.x = r ? r.left + r.width / 2 : window.innerWidth / 2;
        this.y = r ? r.top + r.height / 2 : window.innerHeight / 2;
        this._setzen();
        window.Controller.analog = (gamepad, dt) => this._analog(gamepad, dt);
        this._unten = new Set();
    },

    beenden(ohneAnsicht = false) {
        if (!this.aktiv) return;
        this.aktiv = false;
        window.Controller.analog = null;
        this.el?.remove();
        this.leiste?.remove();
        document.documentElement.classList.remove('tv-osu-spielt');
        window.Mediaplayer?.audio?.pause?.();
        document.querySelector('.Mediaplayer-placeholder.Open')?.classList.remove('Open');
        if (window.TVModus?.aktiv && !ohneAnsicht) window.TVAnsichten?.oeffnen?.('osu');
    },

    _flaeche() {
        const el = document.querySelector('.Mediaplayer-gameplay, .Mediaplayer-cover');
        const r = el?.getBoundingClientRect();
        return r?.width ? r : null;
    },

    _analog(gamepad, dt) {
        const [x = 0, y = 0] = gamepad.axes;
        const b = gamepad.buttons;
        const kurve = v => Math.sign(v) * Math.max(0, Math.abs(v) - 0.12) / 0.88;
        let dx = kurve(x);
        let dy = kurve(y);
        if (b[14]?.pressed) dx = -1; else if (b[15]?.pressed) dx = 1;
        if (b[12]?.pressed) dy = -1; else if (b[13]?.pressed) dy = 1;
        const tempo = (b[5]?.pressed ? 420 : 1300) * dt / 1000;
        if (dx || dy) {
            const r = this._flaeche() || { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
            this.x = Math.max(r.left, Math.min(r.right, this.x + dx * Math.abs(dx) * tempo));
            this.y = Math.max(r.top, Math.min(r.bottom, this.y + dy * Math.abs(dy) * tempo));
            this._setzen();
            this._zeiger('pointermove');
        }
        // A (0) und X (2) halten = Taste unten (für Slider)
        [0, 2].forEach(i => {
            const gedrueckt = Boolean(b[i]?.pressed);
            if (gedrueckt && !this._unten.has(i)) { this._unten.add(i); this._zeiger('pointerdown'); this.el.classList.add('ist-unten'); }
            else if (!gedrueckt && this._unten.has(i)) { this._unten.delete(i); this._zeiger('pointerup'); if (!this._unten.size) this.el.classList.remove('ist-unten'); }
        });
        return true;
    },

    _setzen() {
        this.el.style.transform = `translate(${this.x}px, ${this.y}px)`;
    },

    _zeiger(typ) {
        const ziel = document.elementFromPoint(this.x, this.y);
        if (!ziel) return;
        ziel.dispatchEvent(new PointerEvent(typ, {
            bubbles: true, cancelable: true, composed: true, clientX: this.x, clientY: this.y,
            button: 0, buttons: typ === 'pointerup' ? 0 : (this._unten.size ? 1 : 0), pointerId: 77, pointerType: 'mouse', isPrimary: true
        }));
    },

    taste(name) {
        if (!this.aktiv) return false;
        if (name === 'B') { this.beenden(); return true; }
        if (name === 'START') { window.Mediaplayer?.togglePlayback?.(); return true; }
        return ['A', 'X', 'LB', 'RB', 'Y', 'LT', 'RT'].includes(name); // nicht durchreichen
    }
};

// ==================================================================== Browser im TV-Modus
/* Der echte Astrie Browser (maximiert), dazu Controller-Tasten: LB/RB Tab, LT/RT Zoom, Y Adresse (Bildschirmtastatur),
 * X neuer Tab, B eine Seite zurück (auf der ersten Seite: Fenster weg). Rechter Stick scrollt (Controller.js). */
const TVBrowser = {
    STUFEN: [1, 1.15, 1.3, 1.5, 1.75, 2],

    zoom() {
        const wert = Number(window.Nutzerspeicher?.getSetting?.('tvBrowserZoom', 1.3));
        return this.STUFEN.includes(wert) ? wert : 1.3;
    },

    anwenden() {
        const B = window.AstrieBrowser;
        const inhalt = B?.el?.inhalt;
        if (!inhalt) return;
        const tv = window.TVModus;
        // Ganzer Browser (Tabs, Adresse, Leiste) mit dem TV-Faktor, die Seite selbst zusätzlich mit L2/R2-Zoom
        if (B.root) B.root.style.zoom = tv?.aktiv ? String(tv.faktor()) : '';
        inhalt.style.zoom = tv?.aktiv ? String(this.zoom()) : '';
        this._leiste();
    },

    _leiste() {
        const B = window.AstrieBrowser;
        const wurzel = B?.root;
        if (!wurzel) return;
        wurzel.querySelector(':scope > .Tv-br-leiste')?.remove();
        if (!window.TVModus?.aktiv) return;
        const leiste = window.TVModus._hinweise?.([['A', 'Link öffnen'], ['Y', 'Adresse'], ['LB/RB', 'Tab'], ['LT/RT', `Zoom ${Math.round(this.zoom() * 100)} %`], ['B', 'Zurück']], 'R-Stick scrollt');
        if (!leiste) return;
        leiste.classList.add('Tv-br-leiste');
        wurzel.append(leiste);
    },

    taste(name) {
        const B = window.AstrieBrowser;
        if (!B?.root || !window.TVModus?.aktiv) return false;
        if (name === 'LB' || name === 'RB') {
            const i = B.tabs.findIndex(t => t.id === B.aktiv);
            const n = B.tabs.length;
            if (n > 1) B.aktivieren(B.tabs[(i + (name === 'RB' ? 1 : -1) + n) % n].id);
            return true;
        }
        if (name === 'LT' || name === 'RT') {
            const i = this.STUFEN.indexOf(this.zoom());
            const neu = this.STUFEN[Math.max(0, Math.min(this.STUFEN.length - 1, i + (name === 'RT' ? 1 : -1)))];
            window.Nutzerspeicher?.setSetting?.('tvBrowserZoom', neu);
            this.anwenden();
            return true;
        }
        if (name === 'Y') {
            window.TVTastatur?.oeffnen?.(B.el.adresse, {
                titel: 'Adresse oder Suche',
                vorschlaege: () => [...(B._lesezeichen?.() || []), ...(B._verlauf?.() || [])].map(e => e.url).filter(Boolean)
            });
            return true;
        }
        if (name === 'X') { B.neuerTab('astrie://start'); return true; }
        return false;
    },

    zurueck() {
        const B = window.AstrieBrowser;
        const tab = B?._tab?.();
        if (!window.TVModus?.aktiv || !tab || tab.index <= 0) return false;
        B.zurueck();
        return true;
    }
};

window.TVAnsichten = TVAnsichten;
window.TVOsuSpiel = TVOsuSpiel;
window.TVBrowser = TVBrowser;

(() => {
    const C = window.Controller;
    C?.ebeneAnmelden?.({
        art: 'tv-ansicht',
        el: () => (TVAnsichten.root?.classList.contains('ist-offen') ? TVAnsichten.root : null),
        z: TVAnsichten.Z,
        taste: name => TVAnsichten.taste(name),
        zurueck: () => TVAnsichten.zurueck(),
        stick: (x, y, dt) => Boolean(TVAnsichten.def?.stick?.call(TVAnsichten, x, y, dt, TVAnsichten.ctx))
    });
    C?.ebeneAnmelden?.({
        art: 'osu-spiel',
        el: () => (TVOsuSpiel.aktiv ? TVOsuSpiel.leiste : null),
        z: 9600000,
        taste: name => TVOsuSpiel.taste(name),
        zurueck: () => TVOsuSpiel.beenden()
    });
    if (C) C.fensterTasten.browser = { taste: name => TVBrowser.taste(name), zurueck: () => TVBrowser.zurueck() };
    window.addEventListener('astrie-window-opened', event => { if (event.detail?.id === 'browser') window.setTimeout(() => TVBrowser.anwenden(), 50); });
    window.addEventListener('astrie-tv-modus', () => TVBrowser.anwenden());
    window.addEventListener('astrie-controller', () => TVBrowser._leiste());
    // TV-Modus aus → Ansicht zu
    window.addEventListener('astrie-tv-modus', event => {
        if (!event.detail?.aktiv) {
            TVAnsichten.schliessen(true);
            TVOsuSpiel.beenden(true);
        }
    });
})();
