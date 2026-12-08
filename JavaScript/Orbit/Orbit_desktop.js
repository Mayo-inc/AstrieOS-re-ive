/* Orbit – lebendiger Desktop.
 *
 * Ist im aktiven Sternbild kein Fenster offen, wird der Desktop lebendig: Das Storyboard der laufenden
 * osu!-Map spielt als Hintergrund (sonst das Cover mit sanftem Zoom), dazu Widgets: große Uhr,
 * „Jetzt läuft“ (mit Knöpfen), Erfolge, Mods und ein Kiai-Hinweis.
 * Sobald ein Fenster offen ist, blendet alles aus und das Storyboard hört auf zu zeichnen.
 * Einstellung „orbitDesktop“: { lebendig, widgets } – Kern-Befehle und Einstellungen → Display → Desktop.
 * Erweitert window.Orbit (Orbit.js muss vorher geladen sein). */
(() => {
    const Orbit = window.Orbit;
    if (!Orbit) return;

    const ICON = name => `/Res/Bild/Icon/Topbar/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`;
    const MICON = name => `/Res/Bild/Icon/Mediaplayer/${name}_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg`;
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
    const status = () => (typeof UserStatus !== 'undefined' ? UserStatus : null);
    const SCHALTER = {
        lebendig: { id: 'Orbit-schalter-lebendig', standard: true },
        widgets: { id: 'Orbit-schalter-widgets', standard: true }
    };

    Object.assign(Orbit, {
        DT_EINSTELLUNG: 'orbitDesktop',
        dt: null,
        dtLeer: false,
        dtTrack: null,
        dtStoryboard: null,
        dtCoverUrl: '',

        dtEinstellungen() {
            const gespeichert = window.Nutzerspeicher?.getSetting?.(this.DT_EINSTELLUNG, {}) || {};
            const werte = {};
            Object.entries(SCHALTER).forEach(([key, info]) => { werte[key] = typeof gespeichert[key] === 'boolean' ? gespeichert[key] : info.standard; });
            return werte;
        },

        dtSetzen(key, wert) {
            window.Nutzerspeicher?.setSetting?.(this.DT_EINSTELLUNG, { ...this.dtEinstellungen(), [key]: Boolean(wert) });
            this._dtSchalterAnzeigen();
            this._dtPruefen();
        },

        // ------------------------------------------------------------------ an / aus

        _dtAnwenden(an) {
            if (!this._dtInit) {
                this._dtInit = true;
                const pruefen = () => this.aktiv && this._dtPruefen();
                ['opened', 'closed', 'minimized', 'restored'].forEach(name => window.addEventListener(`astrie-window-${name}`, () => window.setTimeout(pruefen, 20)));
                window.addEventListener('astrie-orbit', event => {
                    if (['sternbild', 'sternbild-wurf'].includes(event.detail?.art)) pruefen();
                });
                // Musik: Start/Pause/Ende – das Widget sofort auffrischen
                ['play', 'pause', 'ended', 'loadedmetadata'].forEach(typ => document.addEventListener(typ, event => {
                    if (event.target?.matches?.('[data-music-player]') && this.aktiv) this._dtMusik();
                }, true));
                status()?.subscribe?.(snapshot => this._dtErfolg(snapshot));
                window.addEventListener('astrie-mods-changed', () => this.aktiv && this._dtMods());
                window.addEventListener('astrie-mod-widgets', () => this.aktiv && this._dtModWidgets());
                window.addEventListener('astrie-account-changed', () => this.aktiv && this._dtPruefen());
                document.addEventListener('settings-template-ready', () => this._dtSchalterBinden());
                document.addEventListener('visibilitychange', pruefen);
                this._dtSchalterBinden();
            }
            if (an) {
                if (!this.dt) this._dtBauen();
                this._dtPruefen();
            } else if (this.dt) {
                this._dtZeigen(false);
                this._dtStoryboardStopp();
            }
        },

        _dtIstLeer() {
            const fenster = Object.values(window.WindowManager?.windows || {});
            return !fenster.some(win => !win.minimized && (!this.sb || this.zuordnung.get(win.id) === this.sb.aktiv));
        },

        _dtPruefen() {
            if (!this.aktiv || !this.dt) return;
            const werte = this.dtEinstellungen();
            const leer = this._dtIstLeer();
            this.dtLeer = leer;
            this.dt.classList.toggle('mit-widgets', werte.widgets);
            this.dt.classList.toggle('lebendig', werte.lebendig);
            this._dtZeigen(leer && (werte.lebendig || werte.widgets));
            this._dtMusik();
            this._dtModWidgets();   // zeichnet auch die Mods-Liste
            this._dtErfolg(status()?.snapshot?.());
        },

        _dtZeigen(an) {
            this.dt.classList.toggle('sichtbar', an);
            document.body.classList.toggle('orbit-lebendig', an && this.dtEinstellungen().lebendig && Boolean(this.dtTrack));
            if (an && !document.hidden) {
                RenderKern.run('orbit-desktop', () => this._dtFrame(), { priority: 30 });
            } else {
                RenderKern.stop('orbit-desktop');
            }
        },

        // ------------------------------------------------------------------ Aufbau

        _dtBauen() {
            const dt = el('div', 'Orbit-desktop');
            dt.setAttribute('aria-label', 'Lebendiger Desktop');

            const buehne = el('div', 'Orbit-dt-buehne');
            this.dtBild = el('img', 'Orbit-dt-bild');
            this.dtBild.alt = '';
            this.dtBild.hidden = true;
            this.dtCanvas = el('canvas', 'Orbit-dt-canvas');
            this.dtCanvas.setAttribute('aria-hidden', 'true');
            buehne.append(this.dtBild, this.dtCanvas, el('div', 'Orbit-dt-vignette'));

            const links = el('div', 'Orbit-dt-spalte links');
            const uhr = el('div', 'Orbit-dt-uhr');
            this.dtUhrZeit = el('b');
            this.dtUhrDatum = el('span');
            uhr.append(this.dtUhrZeit, this.dtUhrDatum);

            // Jetzt läuft
            const musik = el('section', 'Orbit-widget Orbit-w-musik');
            this.dtCover = el('div', 'Orbit-w-cover');
            const coverBild = el('img');
            coverBild.alt = '';
            coverBild.hidden = true;
            this.dtCover.append(coverBild);
            const text = el('div', 'Orbit-w-musik-text');
            this.dtMusikLabel = el('small');
            this.dtMusikTitel = el('b');
            this.dtMusikTitel.dataset.lauftext = 'immer';
            this.dtMusikUnter = el('span');
            const balken = el('div', 'Orbit-w-balken');
            this.dtBalken = el('i');
            balken.append(this.dtBalken);
            const zeile = el('div', 'Orbit-w-musik-zeile');
            this.dtMusikZeit = el('span', 'Orbit-w-zeit');
            const knoepfe = el('div', 'Orbit-w-knoepfe');
            this.dtPlay = bildKnopf('Orbit-w-play', MICON('play_arrow'), 'Abspielen', () => {
                const audio = window.Mediaplayer?.audio;
                if (!audio || !this.dtTrack) return window.openMusikplayerPanel?.();
                audio.paused ? audio.play().catch(() => {}) : audio.pause();
            });
            knoepfe.append(
                bildKnopf('Orbit-w-knopf', MICON('skip_previous'), 'Vorheriger Titel', () => window.Mediaplayer?.step?.(-1)),
                this.dtPlay,
                bildKnopf('Orbit-w-knopf', MICON('skip_next'), 'Nächster Titel', () => window.Mediaplayer?.step?.(1))
            );
            zeile.append(this.dtMusikZeit, knoepfe);
            text.append(this.dtMusikLabel, this.dtMusikTitel, this.dtMusikUnter, balken, zeile);
            musik.append(this.dtCover, text);
            this.dtCover.addEventListener('click', () => (this.buehneOeffnen ? this.buehneOeffnen() : window.openMusikplayerPanel?.()));
            this.dtCover.title = 'Bühne öffnen';
            this.dtMusik = musik;
            links.append(uhr, musik);

            const rechts = el('div', 'Orbit-dt-spalte rechts');
            // Erfolge
            const erfolg = el('section', 'Orbit-widget Orbit-w-erfolg');
            erfolg.addEventListener('click', () => window.openwindow_trophy?.());
            this.dtErfolgKopf = el('h5');
            const e = el('div', 'Orbit-w-erfolg-zeile');
            const pokal = el('span', 'Orbit-w-pokal');
            const pokalBild = el('img');
            pokalBild.src = ICON('trophy');
            pokalBild.alt = '';
            pokal.append(pokalBild);
            e.append(pokal);
            const et = el('div');
            this.dtErfolgTitel = el('b');
            this.dtErfolgText = el('span');
            et.append(this.dtErfolgTitel, this.dtErfolgText);
            e.append(et);
            const eb = el('div', 'Orbit-w-balken gold');
            this.dtErfolgBalken = el('i');
            eb.append(this.dtErfolgBalken);
            this.dtErfolgFuss = el('small');
            erfolg.append(this.dtErfolgKopf, e, eb, this.dtErfolgFuss);
            this.dtErfolgBox = erfolg;

            // Mods
            const mods = el('section', 'Orbit-widget Orbit-w-mods');
            const modsKopf = el('h5', '', 'Mods');
            this.dtModsListe = el('div', 'Orbit-w-mods-liste');
            mods.append(modsKopf, this.dtModsListe);
            this.dtModWidgets = el('div', 'Orbit-w-modwidgets');
            rechts.append(erfolg, mods, this.dtModWidgets);

            this.dtKiai = el('div', 'Orbit-dt-kiai', '✦ KIAI TIME');
            this.dtKiai.setAttribute('aria-hidden', 'true');

            dt.append(buehne, links, rechts, this.dtKiai);
            const hintergrund = document.querySelector('.Desktop-hintergrund');
            if (hintergrund) hintergrund.after(dt);
            else document.body.prepend(dt);
            this.dt = dt;
        },

        // ------------------------------------------------------------------ Pro Bild

        _dtFrame() {
            if (!this.dt || !this.aktiv) return false;
            const jetzt = new Date();
            if (jetzt.getSeconds() !== this._dtSek) {
                this._dtSek = jetzt.getSeconds();
                this.dtUhrZeit.textContent = jetzt.toLocaleTimeString((window.Sprache?.locale || 'de-DE'), { hour: '2-digit', minute: '2-digit' });
                this.dtUhrDatum.textContent = jetzt.toLocaleDateString((window.Sprache?.locale || 'de-DE'), { weekday: 'long', day: 'numeric', month: 'long' });
            }
            const mp = window.Mediaplayer;
            const audio = mp?.audio;
            const track = mp?.tracks?.[mp.currentIndex] || null;
            if ((track?.id || null) !== (this.dtTrack?.id || null)) this._dtMusik();
            if (audio && track) {
                const t = audio.currentTime || 0;
                const d = audio.duration || 0;
                this.dtBalken.style.transform = `scaleX(${d ? Math.min(1, t / d) : 0})`;
                const text = `${zeit(t)} / ${zeit(d)}`;
                if (this.dtMusikZeit.textContent !== text) this.dtMusikZeit.textContent = text;
                const kiai = this._dtKiai(track, t * 1000) && !audio.paused;
                if (kiai !== this._dtKiaiAn) {
                    this._dtKiaiAn = kiai;
                    this.dtKiai.classList.toggle('an', kiai);
                    this.dt.classList.toggle('kiai', kiai);
                }
                // In der Bühne zählt deren Storyboard-Schalter, sonst „Lebendiger Desktop“.
                const zeichnen = this.buOffen ? this.buEbenen?.().storyboard !== false : this.dtEinstellungen().lebendig;
                if (this.dtStoryboard && zeichnen) this.dtStoryboard.bild.zeichnen(t * 1000);
            }
            return true;
        },

        _dtKiai(track, ms) {
            const punkte = track?.beatmap?.timingPoints;
            if (!Array.isArray(punkte) || !punkte.length) return false;
            let kiai = false;
            for (const punkt of punkte) {
                if (punkt.time > ms) break;
                kiai = Boolean(punkt.kiai);
            }
            return kiai;
        },

        // ------------------------------------------------------------------ Musik + Storyboard

        _dtMusik() {
            if (!this.dt) return;
            const mp = window.Mediaplayer;
            const track = mp?.tracks?.[mp.currentIndex] || null;
            const audio = mp?.audio;
            const spielt = Boolean(audio && track && !audio.paused);
            this.dtMusik.classList.toggle('spielt', spielt);
            this.dtMusik.classList.toggle('leer', !track);
            this.dtPlay.querySelector('img').src = MICON(spielt ? 'pause' : 'play_arrow');
            this.dtPlay.setAttribute('aria-label', spielt ? 'Pausieren' : 'Abspielen');
            if (!track) {
                this.dtMusikLabel.textContent = 'MEDIAPLAYER';
                this.dtMusikTitel.textContent = 'Gerade läuft nichts';
                this.dtMusikUnter.textContent = 'Klick auf ▶ und such dir etwas aus.';
                this.dtMusikZeit.textContent = '';
            } else {
                this.dtMusikLabel.textContent = spielt ? (this.dtStoryboard ? 'JETZT LÄUFT · STORYBOARD' : 'JETZT LÄUFT') : 'PAUSIERT';
                this.dtMusikTitel.textContent = track.title || 'Unbekannt';
                const mapper = track.beatmap?.creator ? ` · Map von ${track.beatmap.creator}` : '';
                this.dtMusikUnter.textContent = `${track.artist || 'Unbekannt'}${mapper}`;
            }
            if ((track?.id || null) === (this.dtTrack?.id || null)) {
                this._dtZeigen(this.dt.classList.contains('sichtbar'));
                return;
            }
            // Neuer Titel: Cover und Storyboard austauschen
            this.dtTrack = track;
            this._dtStoryboardStopp();
            if (this.dtCoverUrl) URL.revokeObjectURL(this.dtCoverUrl);
            this.dtCoverUrl = '';
            const cover = track ? this._dtCoverBlob(track) : null;
            if (cover) this.dtCoverUrl = URL.createObjectURL(cover);
            const img = this.dtCover.querySelector('img');
            img.hidden = !this.dtCoverUrl;
            if (this.dtCoverUrl) img.src = this.dtCoverUrl;
            this.dtBild.hidden = !this.dtCoverUrl;
            if (this.dtCoverUrl) this.dtBild.src = this.dtCoverUrl;
            this._dtZeigen(this.dt.classList.contains('sichtbar'));
            if (track) this._dtStoryboardLaden(track);
        },

        _dtCoverBlob(track) {
            const files = track.files || [];
            let cover = null;
            if (track.type === 'osu' && track.beatmap?.backgroundFilename) {
                const name = track.beatmap.backgroundFilename.split('/').pop().toLowerCase();
                cover = files.find(a => a.name?.toLowerCase().split('/').pop() === name);
            }
            cover ||= files.find(a => /\.(png|jpe?g|webp|gif)$/i.test(a.name || ''));
            return cover?.blob instanceof Blob ? cover.blob : null;
        },

        async _dtStoryboardLaden(track) {
            if (track.type !== 'osu' || !(track.files || []).some(f => /\.(osb|osu)$/i.test(f.name))) return;
            const token = (this._dtToken = (this._dtToken || 0) + 1);
            try {
                await window.AstrieRuntime?.loadScript?.('/JavaScript/Medien/Storyboard.js');
                // Läuft das Storyboard schon im Mediaplayer, dieselbe Szene nehmen (spart das Einlesen).
                const mp = window.Mediaplayer;
                let szene = mp?.storyboard?.bild?.szene && mp.tracks[mp.currentIndex] === track ? mp.storyboard.bild.szene : null;
                szene ||= await window.Storyboard?.ausDateien(track.files.map(f => ({ name: f.name, blob: f.blob })), track.beatmap);
                if (!szene || token !== this._dtToken || this.dtTrack !== track) return;
                this.dtStoryboard = { token, bild: window.Storyboard.erstellen(this.dtCanvas, szene) };
                this.dt.classList.add('mit-storyboard');
                this.dt.classList.toggle('sb-verdeckt', Boolean(szene.hintergrundVerdeckt));
                this._dtMusik();
            } catch (fehler) {
                console.warn('[Orbit] Storyboard für den Desktop nicht ladbar:', fehler);
            }
        },

        _dtStoryboardStopp() {
            this._dtToken = (this._dtToken || 0) + 1;
            this.dtStoryboard?.bild.zerstoeren();
            this.dtStoryboard = null;
            this.dt?.classList.remove('mit-storyboard', 'sb-verdeckt');
            if (this.dtCanvas) {
                // eine frische Zeichenfläche (WebGL-Kontexte lassen sich nicht zurücksetzen)
                const neu = el('canvas', 'Orbit-dt-canvas');
                neu.setAttribute('aria-hidden', 'true');
                this.dtCanvas.replaceWith(neu);
                this.dtCanvas = neu;
            }
        },

        // ------------------------------------------------------------------ Erfolge & Mods

        _dtErfolg(snapshot) {
            if (!this.dt || !snapshot) return;
            const definitionen = status()?.achievementDefinitions || [];
            const freigeschaltet = new Set(snapshot.unlocked || []);
            // neu in dieser Sitzung?
            if (this._dtBekannt) {
                const neu = [...freigeschaltet].find(id => !this._dtBekannt.has(id));
                if (neu) this._dtNeu = { id: neu, bis: Date.now() + 10 * 60 * 1000 };
            }
            this._dtBekannt = freigeschaltet;
            let zeige = null;
            let kopf = 'Nächster Erfolg';
            let anteil = 0;
            if (this._dtNeu && this._dtNeu.bis > Date.now()) {
                zeige = definitionen.find(d => d.id === this._dtNeu.id);
                kopf = 'Neuer Erfolg ✦';
                anteil = 1;
            }
            if (!zeige) {
                // offener Erfolg mit dem meisten Fortschritt (keine geheimen)
                let best = -1;
                definitionen.forEach(d => {
                    if (freigeschaltet.has(d.id) || d.category === 'Geheim') return;
                    try {
                        const p = d.progress?.(snapshot, status());
                        const a = p?.target ? Math.min(0.999, (p.current || 0) / p.target) : 0;
                        if (a > best) { best = a; zeige = d; }
                    } catch { /* Fortschritt nicht berechenbar */ }
                });
                anteil = Math.max(0, best);
            }
            this.dtErfolgBox.classList.toggle('neu', kopf !== 'Nächster Erfolg');
            this.dtErfolgKopf.textContent = kopf;
            this.dtErfolgTitel.textContent = zeige?.title || 'Alles geschafft!';
            this.dtErfolgText.textContent = zeige?.description || 'Du hast jeden Erfolg freigeschaltet. (⊙_⊙)';
            this.dtErfolgBalken.style.transform = `scaleX(${anteil})`;
            this.dtErfolgFuss.textContent = `${snapshot.unlockedCount ?? freigeschaltet.size} von ${snapshot.totalCount ?? definitionen.length} Erfolgen`;
        },

        _dtMods() {
            if (!this.dt) return;
            const liste = window.AstrieMods?.liste?.() || [];
            this.dtModsListe.replaceChildren();
            if (!liste.length) {
                const leer = el('button', 'Orbit-w-mods-leer', 'Keine Mods installiert – Modding Bibliothek öffnen');
                leer.type = 'button';
                leer.addEventListener('click', () => window.openModBibliothek?.());
                this.dtModsListe.append(leer);
                return;
            }
            const TEXT = { laeuft: '● läuft', wartet: '○ wartet', fehler: '✕ Fehler', aus: 'aus' };
            const widgets = window.AstrieMods?.alleWidgets?.() || [];
            liste.slice(0, 4).forEach(eintrag => {
                const zeile = el('div', `Orbit-w-mod ${eintrag.zustand}`);
                // Mit Widget: Name „(Widget)“ und – wenn da – die Zahl statt des Zustands (z. B. „42 Besuche“)
                const widget = widgets.find(w => w.modId === eintrag.id);
                const name = `${eintrag.paket?.manifest?.name || eintrag.id}${widget ? ' (Widget)' : ''}`;
                const wert = widget?.zahl ? `${widget.zahl}${widget.einheit ? ` ${widget.einheit}` : ''}` : (TEXT[eintrag.zustand] || eintrag.zustand);
                zeile.append(el('span', '', name), el('span', `Orbit-w-mod-zustand${widget?.zahl ? ' zahl' : ''}`, wert));
                this.dtModsListe.append(zeile);
            });
            if (liste.length > 4) {
                const mehr = el('button', 'Orbit-w-mods-leer', `+ ${liste.length - 4} weitere im Mod Loader`);
                mehr.type = 'button';
                mehr.addEventListener('click', () => window.openModLoader?.());
                this.dtModsListe.append(mehr);
            }
        },

        /** Widgets von Mods (astrie.widget.zeigen) als eigene Karten unter „Mods“. Nur Text – nie HTML der Mod. */
        _dtModWidgets() {
            if (!this.dtModWidgets) return;
            const alle = window.AstrieMods?.alleWidgets?.() || [];
            const sichtbar = alle.slice(0, 3);
            this.dtModWidgets.replaceChildren(...sichtbar.map(w => {
                const karte = el('section', 'Orbit-widget Orbit-w-modw');
                if (w.farbe) karte.style.setProperty('--mw', w.farbe);
                const kopf = el('h5');
                if (w.bild) {
                    const img = el('img');
                    img.src = w.bild;
                    img.alt = '';
                    kopf.append(img);
                }
                kopf.append(el('span', '', w.titel), el('em', '', 'Mod'));
                karte.append(kopf);
                if (w.zahl) {
                    const zahl = el('div', 'Orbit-w-modw-zahl');
                    zahl.append(el('b', '', w.zahl));
                    if (w.einheit) zahl.append(el('span', '', w.einheit));
                    karte.append(zahl);
                }
                if (w.untertitel) karte.append(el('p', 'Orbit-w-modw-unter', w.untertitel));
                w.zeilen.forEach(z => {
                    const zeile = el('div', 'Orbit-w-modw-zeile');
                    zeile.append(el('span', '', z.text), el('b', '', z.wert));
                    karte.append(zeile);
                });
                if (w.fortschritt != null) {
                    const balken = el('div', 'Orbit-w-modw-balken');
                    const fuell = el('i');
                    fuell.style.transform = `scaleX(${w.fortschritt})`;
                    balken.append(fuell);
                    karte.append(balken);
                }
                if (w.knoepfe.length) {
                    const reihe = el('div', 'Orbit-w-modw-knoepfe');
                    w.knoepfe.forEach(k => {
                        const knopf = el('button', '', k.text);
                        knopf.type = 'button';
                        knopf.addEventListener('click', () => {
                            const ok = window.AstrieMods?.widgetKnopf?.(w.modId, w.schluessel, k.id);
                            if (typeof Sound !== 'undefined') Sound.play(ok ? 'default-select' : 'noclick-select');
                        });
                        reihe.append(knopf);
                    });
                    karte.append(reihe);
                }
                karte.setAttribute('aria-label', `Widget von ${w.mod}: ${w.titel}`);
                return karte;
            }));
            if (alle.length > sichtbar.length) {
                const mehr = el('p', 'Orbit-w-modw-mehr', `+ ${alle.length - sichtbar.length} weitere Widgets`);
                this.dtModWidgets.append(mehr);
            }
            this._dtMods();
        },

        // ------------------------------------------------------------------ Einstellungen

        _dtSchalterBinden() {
            Object.entries(SCHALTER).forEach(([key, info]) => {
                const knopf = document.getElementById(info.id)?.closest('.Placeholder-btn');
                if (!knopf || knopf.dataset.orbitDt) return;
                knopf.dataset.orbitDt = key;
                knopf.setAttribute('role', 'switch');
                knopf.tabIndex = 0;
                const umschalten = () => {
                    this.dtSetzen(key, !this.dtEinstellungen()[key]);
                    if (typeof Sound !== 'undefined') Sound.play('default-select');
                };
                knopf.addEventListener('click', umschalten);
                knopf.addEventListener('keydown', event => {
                    if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        umschalten();
                    }
                });
            });
            this._dtSchalterAnzeigen();
        },

        _dtSchalterAnzeigen() {
            const werte = this.dtEinstellungen();
            Object.entries(SCHALTER).forEach(([key, info]) => {
                const span = document.getElementById(info.id);
                if (!span) return;
                span.textContent = werte[key] ? 'an' : 'aus';
                span.closest('.Placeholder-btn')?.setAttribute('aria-checked', String(werte[key]));
            });
        },

        _dtBefehle() {
            const werte = this.dtEinstellungen();
            return [
                { titel: `Lebendigen Desktop ${werte.lebendig ? 'ausschalten' : 'einschalten'}`, unter: 'Storyboard der laufenden Map als Hintergrund, wenn kein Fenster offen ist', icon: ICON('music_note_2'),
                  worte: 'lebendiger desktop storyboard hintergrund live', wert: werte.lebendig ? 'an' : 'aus', los: () => this.dtSetzen('lebendig', !werte.lebendig) },
                { titel: `Desktop-Widgets ${werte.widgets ? 'ausblenden' : 'einblenden'}`, unter: 'Uhr, Jetzt läuft, Erfolge und Mods auf dem leeren Desktop', icon: ICON('alarm'),
                  worte: 'widgets uhr desktop jetzt läuft erfolge mods', wert: werte.widgets ? 'an' : 'aus', los: () => this.dtSetzen('widgets', !werte.widgets) }
            ];
        }
    });

    // Kern-Befehle erweitern; Orbit.anwenden ruft _dtAnwenden über diesen Haken auf.
    const befehle = Orbit._befehle;
    Orbit._befehle = function () {
        return [...befehle.call(this), ...this._dtBefehle()];
    };
    const anwenden = Orbit.anwenden;
    Orbit.anwenden = function (modus) {
        anwenden.call(this, modus);
        this._dtAnwenden(this.aktiv);
    };
})();
