/* Orbit – Mediaplayer-Bühne.
 *
 * Der Mediaplayer als ganzer Bildschirm: Storyboard (oder Cover) groß im Hintergrund, links Titel,
 * Künstler, Map-Werte und Ebenen-Schalter, rechts die Warteschlange, unten eine Wellenform
 * (bei osu!-Maps die Notendichte, sonst die echte Lautstärke) mit goldenen Kiai-Abschnitten.
 * Videos (eigene Video-Titel, Cover-Videos, Beatmap-Videos) laufen groß im Hintergrund; bei Videos blendet die
 * Oberfläche aus, wenn die Maus still steht. Dateien lassen sich per Knopf oder Drag & Drop direkt hier hinzufügen.
 * Öffnen: Mediaplayer in der Orbit-Leiste, Cover im „Jetzt läuft“-Widget, Kern („bühne“). Esc schließt.
 * Den Hintergrund teilt sie sich mit dem lebendigen Desktop (dieselbe Zeichenfläche, kein zweites Storyboard).
 * Erweitert window.Orbit (Orbit.js und Orbit_desktop.js müssen vorher geladen sein). */
(() => {
    const Orbit = window.Orbit;
    if (!Orbit) return;

    const ICON = name => `/Res/Bild/Icon/Topbar/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`;
    const MICON = name => `/Res/Bild/Icon/Mediaplayer/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`;
    const WICON = name => `/Res/Bild/Icon/Window/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`;
    const BALKEN = 150;
    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const bildKnopf = (klasse, icon, label, fn) => {
        const knopf = el('button', klasse);
        knopf.type = 'button';
        knopf.setAttribute('aria-label', label);
        knopf.title = label;
        const img = el('img');
        img.src = icon;
        img.alt = '';
        knopf.append(img);
        knopf.addEventListener('click', fn);
        return knopf;
    };
    const zeit = s => {
        if (!Number.isFinite(s) || s < 0) return '0:00';
        const m = Math.floor(s / 60);
        return `${m}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    };
    const mp = () => window.Mediaplayer || null;
    const VIDEO_ENDUNG = /\.(mp4|webm|mov|m4v|ogv)$/i;
    const DATEI_TYPEN = 'audio/*,video/*,image/*,.mp3,.ogg,.wav,.m4a,.aac,.flac,.opus,.mp4,.webm,.mov,.m4v,.ogv,.osz,.osu,.osb';
    const hatDateien = event => [...(event.dataTransfer?.types || [])].includes('Files');
    const dateiName = asset => (asset?.name || '').toLowerCase().split('/').pop();

    Object.assign(Orbit, {
        BU_EINSTELLUNG: 'orbitBuehne',
        buOffen: false,
        bu: null,
        buWellen: new Map(),   // Track-ID → Werte 0..1
        buCover: new Map(),    // Track-ID → Blob-URL

        buEbenen() {
            const g = window.Nutzerspeicher?.getSetting?.(this.BU_EINSTELLUNG, {}) || {};
            return { storyboard: g.storyboard !== false, video: g.video !== false };
        },

        // ------------------------------------------------------------------ Öffnen / Schließen

        buehneUmschalten() {
            this.buOffen ? this.buehneSchliessen() : this.buehneOeffnen();
        },

        /** Mediaplayer laden (ohne sein Panel sichtbar zu lassen) und auf die Bibliothek warten. */
        async _mpBereit() {
            if (!mp()?.bound) {
                const warOffen = document.querySelector('.Mediaplayer-placeholder.Open');
                await window.AstrieRuntime?.open?.('musikplayer');
                if (!warOffen) document.querySelector('.Mediaplayer-placeholder')?.classList.remove('Open');
            }
            await mp()?.libraryReady;
            return mp();
        },

        async buehneOeffnen() {
            if (!this.aktiv || this.buOffen) return;
            if (this.offen) this.kernSchliessen();
            this.uebersichtSchliessen?.();
            this.buOffen = true;
            if (!this.bu) this._buBauen();
            document.querySelector('.Mediaplayer-placeholder.Open')?.classList.remove('Open');
            this.bu.hidden = false;
            // Hintergrund des lebendigen Desktops ausleihen
            const hintergrund = this.dt?.querySelector('.Orbit-dt-buehne');
            if (hintergrund) this.buHintergrund.append(hintergrund);
            requestAnimationFrame(() => this.bu.classList.add('Open'));
            if (typeof Sound !== 'undefined') Sound.play('menu-open');
            this._aktualisieren();
            await this._mpBereit();
            if (!this.buOffen) return;
            this._dtMusik?.();
            this._buMusik();
            this._dtZeigen?.(this.dt?.classList.contains('sichtbar'));
            this.bu.querySelector('.Orbit-bu-play')?.focus({ preventScroll: true });
        },

        buehneSchliessen() {
            if (!this.buOffen) return;
            this.buOffen = false;
            this.bu.classList.remove('Open');
            if (typeof Sound !== 'undefined') Sound.play('menu-close');
            window.setTimeout(() => {
                if (this.buOffen) return;
                this.bu.hidden = true;
                this._buVideoWeg();
                const hintergrund = this.buHintergrund.querySelector('.Orbit-dt-buehne');
                if (hintergrund && this.dt) this.dt.prepend(hintergrund);
                this.buCover.forEach(url => URL.revokeObjectURL(url));
                this.buCover.clear();
                this._dtZeigen?.(this.dt?.classList.contains('sichtbar'));
            }, 260);
            this._aktualisieren();
        },

        // ------------------------------------------------------------------ Aufbau

        _buBauen() {
            const bu = el('section', 'Orbit-buehne');
            bu.hidden = true;
            bu.setAttribute('role', 'dialog');
            bu.setAttribute('aria-label', 'Mediaplayer-Bühne');
            this.buHintergrund = el('div', 'Orbit-bu-hintergrund');

            const info = el('div', 'Orbit-bu-info');
            this.buLabel = el('small');
            this.buTitel = el('h1');
            this.buKuenstler = el('div', 'Orbit-bu-kuenstler');
            this.buWerte = el('div', 'Orbit-bu-werte');
            this.buSchalter = el('div', 'Orbit-bu-schalter');
            info.append(this.buLabel, this.buTitel, this.buKuenstler, this.buWerte, this.buSchalter);

            const oben = el('div', 'Orbit-bu-oben');
            oben.append(
                this.buHochladenKnopf = bildKnopf('Orbit-bu-rund', MICON('upload'), 'Dateien hinzufügen – Musik, Videos, osu!-Maps (oder hierher ziehen)', () => this._buWaehlen()),
                bildKnopf('Orbit-bu-rund', ICON('folder'), 'Bibliothek (klassischer Mediaplayer)', () => {
                    this.buehneSchliessen();
                    window.openMusikplayerPanel?.();
                }),
                bildKnopf('Orbit-bu-rund', WICON('close'), 'Bühne schließen (Esc)', () => this.buehneSchliessen())
            );

            const liste = el('aside', 'Orbit-bu-liste');
            this.buListeKopf = el('h4');
            this.buListe = el('div', 'Orbit-bu-titel');
            this.buListe.setAttribute('role', 'listbox');
            liste.append(this.buListeKopf, this.buListe);

            const unten = el('div', 'Orbit-bu-unten');
            this.buWelle = el('div', 'Orbit-bu-welle');
            this.buWelle.setAttribute('role', 'slider');
            this.buWelle.setAttribute('aria-label', 'Position im Titel');
            this.buWelle.tabIndex = 0;
            this.buBalken = Array.from({ length: BALKEN }, () => el('i'));
            this.buKiaiSpur = el('div', 'Orbit-bu-kiai-spur');
            this.buWelle.append(...this.buBalken, this.buKiaiSpur);
            const springen = event => {
                const audio = mp()?.audio;
                const r = this.buWelle.getBoundingClientRect();
                if (!audio || !Number.isFinite(audio.duration)) return;
                audio.currentTime = Math.max(0, Math.min(1, (event.clientX - r.left) / r.width)) * audio.duration;
            };
            this.buWelle.addEventListener('pointerdown', event => {
                springen(event);
                const ziehen = e => springen(e);
                const los = () => { window.removeEventListener('pointermove', ziehen); window.removeEventListener('pointerup', los); };
                window.addEventListener('pointermove', ziehen);
                window.addEventListener('pointerup', los);
            });
            this.buWelle.addEventListener('keydown', event => {
                const audio = mp()?.audio;
                if (!audio) return;
                if (event.key === 'ArrowRight') audio.currentTime = Math.min(audio.duration || 0, audio.currentTime + 5);
                else if (event.key === 'ArrowLeft') audio.currentTime = Math.max(0, audio.currentTime - 5);
                else return;
                event.preventDefault();
            });

            const zeile = el('div', 'Orbit-bu-zeile');
            this.buZeitL = el('span', 'Orbit-bu-zeit');
            this.buZeitR = el('span', 'Orbit-bu-zeit rechts');
            const mitte = el('div', 'Orbit-bu-steuer');
            this.buZufall = bildKnopf('Orbit-bu-knopf', MICON('shuffle'), 'Zufällige Reihenfolge', () => {
                const an = !window.Nutzerspeicher?.getSetting?.('mediaplayerShuffle', false);
                window.Nutzerspeicher?.setSetting?.('mediaplayerShuffle', an);
                document.querySelector('[data-player-shuffle]')?.setAttribute('aria-pressed', String(an));
                this._buMusik();
            });
            this.buPlay = bildKnopf('Orbit-bu-play', MICON('play_arrow'), 'Abspielen', () => mp()?.togglePlayback?.());
            mitte.append(
                this.buZufall,
                bildKnopf('Orbit-bu-knopf', MICON('skip_previous'), 'Vorheriger Titel', () => mp()?.step?.(-1)),
                this.buPlay,
                bildKnopf('Orbit-bu-knopf', MICON('skip_next'), 'Nächster Titel', () => mp()?.step?.(1)),
                bildKnopf('Orbit-bu-knopf', ICON('menu'), 'Warteschlange ein-/ausblenden', () => bu.classList.toggle('ohne-liste'))
            );
            zeile.append(this.buZeitL, mitte, this.buZeitR);
            unten.append(this.buWelle, zeile);

            this.buLeer = el('div', 'Orbit-bu-leer');
            const leerKnopf = el('button', 'Orbit-knopf haupt', 'Dateien wählen');
            leerKnopf.type = 'button';
            leerKnopf.addEventListener('click', () => this._buWaehlen());
            this.buLeer.append(el('b', '', 'Noch keine Musik da'), el('span', '', 'Lade Lieder, Videos oder osu!-Beatmaps (.osz) hoch – oder zieh sie einfach hierher. Maps gibt es auch im Browser unter „osu! Beatmaps“.'), leerKnopf);

            // Hochladen: Dateiauswahl und Drag & Drop, beides landet in der Mediathek des Mediaplayers
            this.buDatei = el('input');
            this.buDatei.type = 'file';
            this.buDatei.multiple = true;
            this.buDatei.accept = DATEI_TYPEN;
            this.buDatei.hidden = true;
            this.buDatei.addEventListener('change', () => {
                const dateien = [...this.buDatei.files];
                this.buDatei.value = '';
                this._buHochladen(dateien);
            });
            const ablage = el('div', 'Orbit-bu-ablage');
            ablage.append(el('b', '', 'Loslassen zum Hinzufügen'), el('span', '', 'Musik, Videos, osu!-Maps (.osz/.osu) – Bilder werden zum Cover'));
            let tiefe = 0;
            bu.addEventListener('dragenter', event => {
                if (!hatDateien(event)) return;
                event.preventDefault();
                tiefe += 1;
                bu.classList.add('ziehen');
                this._buWach();
            });
            bu.addEventListener('dragover', event => {
                if (!hatDateien(event)) return;
                event.preventDefault();
                event.dataTransfer.dropEffect = 'copy';
            });
            bu.addEventListener('dragleave', event => {
                if (!hatDateien(event)) return;
                tiefe = Math.max(0, tiefe - 1);
                if (!tiefe) bu.classList.remove('ziehen');
            });
            bu.addEventListener('drop', event => {
                if (!hatDateien(event)) return;
                event.preventDefault();
                event.stopPropagation();
                tiefe = 0;
                bu.classList.remove('ziehen');
                this._buHochladen([...event.dataTransfer.files]);
            });

            // Kino: bei Videos blendet die Oberfläche aus, wenn die Maus still steht
            ['pointermove', 'pointerdown', 'keydown', 'wheel'].forEach(typ => bu.addEventListener(typ, () => this._buWach(), { passive: true }));
            this.buHintergrund.addEventListener('click', () => { if (this.buVideo) mp()?.togglePlayback?.(); });

            bu.append(this.buHintergrund, el('div', 'Orbit-bu-schatten'), info, oben, liste, unten, this.buLeer, ablage, this.buDatei);
            document.body.append(bu);
            this.bu = bu;

            document.addEventListener('keydown', event => {
                if (!this.buOffen || this.offen || event.defaultPrevented) return;
                if (event.key === 'Escape') {
                    event.preventDefault();
                    this.buehneSchliessen();
                } else if (event.key === ' ' && !event.target.closest?.('input, textarea, button, [contenteditable]')) {
                    event.preventDefault();
                    mp()?.togglePlayback?.();
                }
            });
        },

        // ------------------------------------------------------------------ Inhalt

        _buMusik() {
            if (!this.bu || !this.buOffen) return;
            const player = mp();
            const tracks = player?.tracks || [];
            const track = tracks[player?.currentIndex] || null;
            const audio = player?.audio;
            const spielt = Boolean(audio && track && !audio.paused);
            this.bu.classList.toggle('leer', !tracks.length);
            this.bu.classList.toggle('ohne-sb', !this.buEbenen().storyboard);
            this.buPlay.querySelector('img').src = MICON(spielt ? 'pause' : 'play_arrow');
            this.buPlay.setAttribute('aria-label', spielt ? 'Pausieren' : 'Abspielen');
            const zufall = Boolean(window.Nutzerspeicher?.getSetting?.('mediaplayerShuffle', false));
            this.buZufall.classList.toggle('an', zufall);
            this.buZufall.setAttribute('aria-pressed', String(zufall));
            const beatmap = track?.beatmap;
            this._buVideo(track);
            const teile = [spielt ? 'JETZT LÄUFT' : (track ? 'PAUSIERT' : 'MEDIAPLAYER')];
            if (this.buVideo) teile.push('VIDEO');
            if (this.dtStoryboard && this.buEbenen().storyboard) teile.push('STORYBOARD');
            if (this._dtKiaiAn) teile.push('KIAI');
            this.buLabel.textContent = teile.join(' · ');
            this.buTitel.textContent = track?.title || 'Wähl dir einen Titel';
            this.buKuenstler.textContent = track ? `${track.artist || 'Unbekannt'}${beatmap?.creator ? ` · Map von ${beatmap.creator}` : ''}` : 'Rechts aus der Warteschlange – oder Musik hochladen.';

            // Werte der Map als Chips
            this.buWerte.replaceChildren();
            if (beatmap) {
                const bpm = (() => {
                    const p = (beatmap.timingPoints || []).find(t => t.uninherited && t.beatLength > 0);
                    return p ? Math.round(60000 / p.beatLength) : 0;
                })();
                const chips = [
                    [beatmap.difficultyName || 'Normal', 'haupt'],
                    bpm && [`${bpm} BPM`],
                    [`CS ${+beatmap.circleSize.toFixed(1)}`],
                    [`AR ${+beatmap.approachRate.toFixed(1)}`],
                    [`OD ${+beatmap.overallDifficulty.toFixed(1)}`],
                    [`${(beatmap.hitObjects || []).length} Noten`]
                ].filter(Boolean);
                chips.forEach(([text, art]) => this.buWerte.append(el('span', art || '', text)));
            } else if (track) {
                const name = track.blob?.name || '';
                let format = (name.match(/\.([a-z0-9]{2,5})$/i)?.[1] || (track.blob?.type || '').split('/')[1] || '').toUpperCase();
                format = { MPEG: 'MP3', 'X-WAV': 'WAV', WAVE: 'WAV', QUICKTIME: 'MOV', 'X-M4A': 'M4A', MP4A: 'M4A' }[format] || format;
                const chips = [[track.type === 'video' ? 'Video' : 'Audio', 'haupt'], format && [format]];
                const video = this.buVideo;
                if (track.type === 'video' && video?.videoHeight) chips.push([`${video.videoHeight}p`]);
                else if (track.type !== 'video' && this._buVideoQuelle(track)) chips.push(['Cover-Video']);
                if (track.blob?.size) chips.push([`${(track.blob.size / 1048576).toFixed(1).replace('.', ',')} MB`]);
                chips.filter(Boolean).forEach(([text, art]) => this.buWerte.append(el('span', art || '', text)));
            }
            const zustand = `${track?.id || ''}:${spielt}`;
            if (zustand !== this._buZustand) {
                this._buZustand = zustand;
                this._buWach();
            }
            this._buSchalterRendern();
            this._buListe(tracks, player?.currentIndex ?? -1);
            this._buWelle(track);
        },

        _buSchalterRendern() {
            const osu = window.Nutzerspeicher?.getSetting?.('osuOptions', {}) || {};
            const player = mp();
            const track = player?.tracks?.[player.currentIndex];
            const ebene = name => () => {
                window.Nutzerspeicher?.setSetting?.(this.BU_EINSTELLUNG, { ...this.buEbenen(), [name]: !this.buEbenen()[name] });
                this._buMusik();
            };
            const schalter = [
                this._buVideoQuelle(track) && ['Video', this.buEbenen().video, ebene('video')],
                track?.type === 'osu' && ['Storyboard', this.buEbenen().storyboard, ebene('storyboard')],
                ['Kiai-Sterne', Boolean(osu.enabled && osu.starFountains), () => this._osuSchalter('starFountains')],
                ['Kiai-Blitz', Boolean(osu.enabled && osu.kiaiFlash), () => this._osuSchalter('kiaiFlash')]
            ].filter(Boolean);
            this.buSchalter.replaceChildren();
            schalter.forEach(([name, an, fn]) => {
                const knopf = el('button', `Orbit-bu-ebene${an ? ' an' : ''}`, name);
                knopf.type = 'button';
                knopf.setAttribute('aria-pressed', String(an));
                knopf.addEventListener('click', () => { fn(); if (typeof Sound !== 'undefined') Sound.play('default-select'); });
                this.buSchalter.append(knopf);
            });
        },

        /** Schaltet eine osu!-Option über die echten Knöpfe in den Einstellungen (gleiche Logik, gleiche Speicherung). */
        _osuSchalter(key) {
            const optionen = window.Nutzerspeicher?.getSetting?.('osuOptions', {}) || {};
            const knopf = k => document.querySelector(`[data-osu-setting="${k}"]`);
            mp()?.attachSettingsControls?.();
            if (!optionen.enabled) knopf('enabled')?.click();
            knopf(key)?.click();
            window.setTimeout(() => this._buSchalterRendern(), 30);
        },

        _buListe(tracks, aktuell) {
            this.buListeKopf.textContent = `Warteschlange · ${tracks.length} ${tracks.length === 1 ? 'Titel' : 'Titel'}`;
            const reihenfolge = tracks.map((t, i) => i);
            // ab dem aktuellen Titel, dann von vorne
            const start = Math.max(0, aktuell);
            const sortiert = [...reihenfolge.slice(start), ...reihenfolge.slice(0, start)].slice(0, 60);
            this.buListe.replaceChildren();
            sortiert.forEach(i => {
                const track = tracks[i];
                const zeile = el('button', `Orbit-bu-track${i === aktuell ? ' an' : ''}`);
                zeile.type = 'button';
                zeile.setAttribute('role', 'option');
                zeile.setAttribute('aria-selected', String(i === aktuell));
                const cover = el('span', 'Orbit-bu-cover');
                const url = this._buCoverUrl(track);
                if (url) {
                    const img = el('img');
                    img.src = url;
                    img.alt = '';
                    img.loading = 'lazy';
                    cover.append(img);
                } else {
                    cover.style.background = `linear-gradient(135deg, hsl(${(i * 47) % 360} 70% 62%), hsl(${(i * 47 + 50) % 360} 60% 38%))`;
                }
                const text = el('span', 'Orbit-bu-track-text');
                const titel = el('b', '', track.title || 'Unbekannt');
                titel.dataset.lauftext = 'hover';
                text.append(titel, el('span', '', `${track.artist || 'Unbekannt'}${track.beatmap?.difficultyName ? ` · [${track.beatmap.difficultyName}]` : ''}`));
                zeile.append(cover, text);
                if (i === aktuell) zeile.append(el('em', '', '▶'));
                zeile.dataset.lauftextBereich = '';
                zeile.addEventListener('click', () => mp()?.select?.(i, true));
                this.buListe.append(zeile);
            });
        },

        _buCoverUrl(track) {
            if (!track) return '';
            if (this.buCover.has(track.id)) return this.buCover.get(track.id);
            const blob = this._dtCoverBlob?.(track);
            const url = blob ? URL.createObjectURL(blob) : '';
            this.buCover.set(track.id, url);
            return url;
        },

        // ------------------------------------------------------------------ Hochladen

        _buWaehlen() {
            this.buDatei?.click();
        },

        async _buHochladen(dateien) {
            if (!dateien?.length) return;
            const player = await this._mpBereit();
            if (!player?.importFiles) return;
            const vorher = player.tracks.length;
            this.bu.classList.add('laedt');
            try {
                await player.importFiles(dateien);
            } finally {
                this.bu?.classList.remove('laedt');
            }
            // Läuft gerade nichts, gleich das erste Neue abspielen.
            if (player.tracks.length > vorher && player.audio.paused) player.select(vorher, true);
            this._buMusik();
        },

        // ------------------------------------------------------------------ Video

        /** Welches Video zum Titel gehört: der Titel selbst, ein Cover-Video oder das Video der Beatmap. */
        _buVideoQuelle(track) {
            if (!track) return null;
            if (track.type === 'video') return { haupt: true, schluessel: `${track.id}:haupt` };
            const files = track.files || [];
            if (track.type === 'osu') {
                const name = track.beatmap?.videoFilename?.split('/').pop().toLowerCase();
                const asset = name && files.find(a => dateiName(a) === name);
                return asset ? { asset, versatz: (track.beatmap.videoOffset || 0) / 1000, schluessel: `${track.id}:${asset.name}` } : null;
            }
            const asset = files.find(a => VIDEO_ENDUNG.test(a.name || ''));
            return asset ? { asset, versatz: 0, schleife: true, schluessel: `${track.id}:${asset.name}` } : null;
        },

        _buVideo(track) {
            const player = mp();
            const quelle = this.buOffen && player && this.buEbenen().video ? this._buVideoQuelle(track) : null;
            const schluessel = quelle?.schluessel || '';
            if (schluessel === (this._buVideoFuer || '')) return;
            this._buVideoWeg();
            if (!quelle) return;
            this._buVideoFuer = schluessel;
            let video;
            if (quelle.haupt) {
                // Video-Titel: das Wiedergabe-Element des Mediaplayers selbst zeigen (immer synchron, nur einmal dekodiert)
                video = player.audio;
                video.classList.add('haupt');
                this._buHauptVideo = true;
            } else {
                video = el('video');
                video.muted = true;
                video.playsInline = true;
                video.preload = 'auto';
                video.loop = Boolean(quelle.schleife);
                video.src = player.assetUrl(track, quelle.asset);
                this._buVideoVersatz = quelle.versatz;
            }
            video.classList.add('Orbit-bu-video');
            video.hidden = false;
            const bild = this.buHintergrund.querySelector('.Orbit-dt-bild');
            if (bild) bild.after(video);
            else this.buHintergrund.prepend(video);
            this.buVideo = video;
            this.bu.classList.add('mit-video');
        },

        _buVideoWeg() {
            const video = this.buVideo;
            this.buVideo = null;
            this._buVideoFuer = '';
            this.bu?.classList.remove('mit-video', 'ruhig');
            if (!video) return;
            video.classList.remove('Orbit-bu-video', 'haupt');
            if (this._buHauptVideo) {
                video.hidden = true;
                document.body.append(video);
            } else {
                video.pause();
                video.removeAttribute('src');
                video.load();
                video.remove();
            }
            this._buHauptVideo = false;
        },

        /** Cover- und Beatmap-Videos laufen stumm mit der Musik mit. */
        _buVideoSync(audio, t) {
            const video = this.buVideo;
            if (!video || this._buHauptVideo) return;
            const soll = t - (this._buVideoVersatz || 0);
            const vorher = soll < 0;
            video.classList.toggle('wartet', vorher);
            if (vorher || audio.paused) {
                if (!video.paused) video.pause();
                if (vorher) return;
            }
            const dauer = video.duration;
            const ziel = video.loop && dauer ? soll % dauer : soll;
            if (video.readyState >= 1 && (!dauer || ziel < dauer) && Math.abs(video.currentTime - ziel) > (audio.paused ? 0.05 : 0.3)) {
                try { video.currentTime = ziel; } catch {}
            }
            if (!audio.paused && video.paused && (!dauer || ziel < dauer)) video.play().catch(() => {});
        },

        /** Bewegung: Oberfläche zeigen; bei laufendem Video nach 3 s wieder ausblenden. */
        _buWach() {
            if (!this.bu) return;
            this.bu.classList.remove('ruhig');
            window.clearTimeout(this._buRuheTimer);
            if (!this.buOffen || !this.buVideo) return;
            this._buRuheTimer = window.setTimeout(() => {
                const audio = mp()?.audio;
                const fokusImText = this.bu.querySelector('input:focus, textarea:focus');
                if (this.buOffen && this.buVideo && audio && !audio.paused && !fokusImText && !this.bu.classList.contains('ziehen')) {
                    this.bu.classList.add('ruhig');
                }
            }, 3000);
        },

        // ------------------------------------------------------------------ Wellenform

        _buWelle(track) {
            if (this._buWelleFuer === (track?.id || null) && this._buDauer === (mp()?.audio?.duration || 0)) return;
            this._buWelleFuer = track?.id || null;
            this._buDauer = mp()?.audio?.duration || 0;
            this._buIndex = -1;
            this.buBalken.forEach(b => b.classList.remove('gespielt'));
            const werte = track ? this.buWellen.get(track.id) : null;
            this._buWelleZeichnen(werte || new Array(BALKEN).fill(0.18));
            this._buKiaiZeichnen(track);
            if (track && !werte) this._buWelleBerechnen(track);
        },

        _buWelleZeichnen(werte) {
            this.buBalken.forEach((b, i) => { b.style.height = `${Math.round(12 + werte[i] * 88)}%`; });
        },

        _buKiaiZeichnen(track) {
            this.buKiaiSpur.replaceChildren();
            const punkte = track?.beatmap?.timingPoints;
            const dauerMs = (mp()?.audio?.duration || 0) * 1000;
            if (!Array.isArray(punkte) || !dauerMs) return;
            let start = null;
            const abschnitt = (von, bis) => {
                const balken = el('i');
                balken.style.left = `${(von / dauerMs) * 100}%`;
                balken.style.width = `${Math.max(0.4, ((bis - von) / dauerMs) * 100)}%`;
                this.buKiaiSpur.append(balken);
            };
            punkte.forEach(p => {
                if (p.kiai && start === null) start = p.time;
                else if (!p.kiai && start !== null) { abschnitt(start, p.time); start = null; }
            });
            if (start !== null) abschnitt(start, dauerMs);
        },

        async _buWelleBerechnen(track) {
            let werte = null;
            try {
                if (track.beatmap?.hitObjects?.length) {
                    // osu!: Notendichte über die Zeit
                    const objekte = track.beatmap.hitObjects;
                    const dauer = Math.max((mp()?.audio?.duration || 0) * 1000, objekte[objekte.length - 1].time + 1500);
                    const zaehler = new Array(BALKEN).fill(0);
                    objekte.forEach(o => { zaehler[Math.min(BALKEN - 1, Math.floor((o.time / dauer) * BALKEN))] += 1; });
                    werte = zaehler;
                } else if (track.blob instanceof Blob && track.blob.size < 30 * 1024 * 1024) {
                    // sonst: echte Lautstärke aus dem Audio
                    const ctx = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 44100);
                    const daten = await ctx.decodeAudioData(await track.blob.arrayBuffer());
                    const kanal = daten.getChannelData(0);
                    const schritt = Math.floor(kanal.length / BALKEN);
                    werte = Array.from({ length: BALKEN }, (_, i) => {
                        let summe = 0;
                        for (let k = i * schritt; k < (i + 1) * schritt; k += 64) summe += kanal[k] * kanal[k];
                        return Math.sqrt(summe / Math.max(1, schritt / 64));
                    });
                }
            } catch (fehler) {
                console.info('[Orbit] Wellenform nicht berechenbar:', fehler?.message || fehler);
            }
            if (!werte) return;
            // glätten und auf 0..1 bringen
            const glatt = werte.map((w, i) => (werte[i - 1] ?? w) * 0.25 + w * 0.5 + (werte[i + 1] ?? w) * 0.25);
            const max = Math.max(...glatt) || 1;
            const normal = glatt.map(w => Math.pow(w / max, 0.8));
            this.buWellen.set(track.id, normal);
            if (this._buWelleFuer === track.id) this._buWelleZeichnen(normal);
        },

        /** Pro Bild (aus dem Desktop-Zeichentakt): Position, Zeit, Kiai. */
        _buFrame(track, audio) {
            if (!this.buOffen || !audio) return;
            const t = audio.currentTime || 0;
            const d = audio.duration || 0;
            this._buVideoSync(audio, t);
            if (d && d !== this._buDauer) this._buWelle(track);
            const index = d ? Math.min(BALKEN, Math.floor((t / d) * BALKEN)) : 0;
            if (index !== this._buIndex) {
                this.buBalken.forEach((b, i) => b.classList.toggle('gespielt', i < index));
                this._buIndex = index;
                this.buWelle.setAttribute('aria-valuenow', String(Math.round(t)));
                this.buWelle.setAttribute('aria-valuemax', String(Math.round(d)));
            }
            const links = zeit(t);
            if (this.buZeitL.textContent !== links) this.buZeitL.textContent = links;
            const rechts = zeit(d);
            if (this.buZeitR.textContent !== rechts) this.buZeitR.textContent = rechts;
            if (this._buKiai !== this._dtKiaiAn) {
                this._buKiai = this._dtKiaiAn;
                this.bu.classList.toggle('kiai', Boolean(this._dtKiaiAn));
                this._buMusik();
            }
        }
    });

    // ------------------------------------------------------------------ Einhängen

    // Mediaplayer in der Leiste öffnet in Orbit die Bühne
    const appKlick = Orbit._appKlick;
    Orbit._appKlick = function (app) {
        if (app.id === 'musikplayer') {
            this.buehneUmschalten();
            return;
        }
        appKlick.call(this, app);
    };
    const appOffen = Orbit._appOffen;
    Orbit._appOffen = function (app) {
        if (app.id === 'musikplayer' && this.buOffen) return 'aktiv';
        return appOffen.call(this, app);
    };
    // Musik aus dem Kern: abspielen und die Bühne zeigen
    Orbit._abspielen = async function (id) {
        const player = await this._mpBereit();
        const index = player?.tracks?.findIndex(t => t.id === id) ?? -1;
        if (index >= 0) player.select(index, true);
        this.buehneOeffnen();
    };
    const befehle = Orbit._befehle;
    Orbit._befehle = function () {
        return [{ titel: 'Mediaplayer-Bühne', unter: 'Musik im ganzen Bildschirm, mit Storyboard', icon: ICON('music_note_2'), worte: 'bühne mediaplayer vollbild musik player storyboard', los: () => this.buehneOeffnen() },
            ...befehle.call(this)];
    };
    // Musik-Änderungen und Zeichentakt vom lebendigen Desktop mitnutzen
    const dtMusik = Orbit._dtMusik;
    Orbit._dtMusik = function () {
        dtMusik.call(this);
        this._buMusik();
    };
    const dtZeigen = Orbit._dtZeigen;
    Orbit._dtZeigen = function (an) {
        dtZeigen.call(this, an);
        if (this.buOffen && !document.hidden) RenderKern.run('orbit-desktop', () => this._dtFrame(), { priority: 30 });
    };
    const dtFrame = Orbit._dtFrame;
    Orbit._dtFrame = function () {
        const weiter = dtFrame.call(this);
        const player = mp();
        this._buFrame(player?.tracks?.[player.currentIndex], player?.audio);
        return weiter;
    };
    const anwenden = Orbit.anwenden;
    Orbit.anwenden = function (modus) {
        anwenden.call(this, modus);
        if (!this.aktiv) this.buehneSchliessen();
    };
})();
