/* Orbit – Schnell-Panel an der Glocke.
 *
 * In Orbit bekommt das Benachrichtigungs-Panel (Benachrichtigen.js) oben einen eigenen Teil:
 *   Kacheln:     „Jetzt läuft“-Meldung · Nicht stören · Material You · Zerbrechen beim Wurf ·
 *                Storyboard-Hintergrund (lebendiger Desktop) · Wecker
 *   Lautstärke:  Gesamtlautstärke (dieselbe Einstellung wie Einstellungen → Audio), Klick aufs Symbol = stumm
 *   Jetzt läuft: Cover, Titel, Fortschritt, Play/Pause – ein Klick öffnet die Bühne
 * Darunter bleiben Verlauf, Wischen und Werfen wie gehabt; „Gerade aktiv“ fällt in Orbit weg (steckt in den Kacheln).
 *
 * Wecker (Einstellung „orbitWecker“: { zeit: 'HH:MM', ziel: Zeitstempel }): klingelt einmal zur nächsten
 * passenden Uhrzeit, auch bei „Nicht stören“ und im klassischen Desktop. „Aus“ oder „5 Min. später“.
 * Erweitert window.Orbit (Orbit.js muss vorher geladen sein). */
(() => {
    const Orbit = window.Orbit;
    if (!Orbit) return;

    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const SVG = {
        musik: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
        mond: '<path d="M20.5 13.6A8.5 8.5 0 1 1 10.4 3.5a6.6 6.6 0 0 0 10.1 10.1z"/>',
        palette: '<path d="M12 2.5a9.5 9.5 0 0 0 0 19c1 0 1.6-.8 1.6-1.6 0-.5-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.6 1.6-1.6h1.9a5.7 5.7 0 0 0 5.7-5.7C22 6 17.5 2.5 12 2.5z"/><circle cx="7.5" cy="11.5" r="1.2"/><circle cx="10" cy="7" r="1.2"/><circle cx="15" cy="7" r="1.2"/>',
        glas: '<path d="M6 3h12l-1.6 17.2a1 1 0 0 1-1 .8H8.6a1 1 0 0 1-1-.8z"/><path d="m12.5 3-2 5 3.5 2.5-2.5 4.5"/>',
        funkeln: '<path d="m11 3 1.9 5.1L18 10l-5.1 1.9L11 17l-1.9-5.1L4 10l5.1-1.9z"/><path d="m18.5 14.5.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
        wecker: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2"/><path d="M5 3 2 6"/><path d="m22 6-3-3"/>',
        laut: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/>',
        leise: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/>',
        stumm: '<path d="M11 5 6 9H2v6h4l5 4z"/><path d="m22 9-6 6"/><path d="m16 9 6 6"/>',
        play: '<path d="M7 4.5v15l12-7.5z" class="voll"/>',
        pause: '<path d="M7 4h3.5v16H7zM13.5 4H17v16h-3.5z" class="voll"/>'
    };
    const svg = name => `<svg viewBox="0 0 24 24" aria-hidden="true">${SVG[name] || ''}</svg>`;
    const zeit = s => {
        if (!Number.isFinite(s) || s < 0) return '0:00';
        return `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    };
    const zwei = n => String(n).padStart(2, '0');
    const ns = () => window.Nutzerspeicher;
    const bn = () => window.Benachrichtigungen;
    const mp = () => window.Mediaplayer || null;
    const ton = name => { if (typeof Sound !== 'undefined') Sound.play(name); };

    Object.assign(Orbit, {
        WECKER_EINSTELLUNG: 'orbitWecker',
        pn: null,

        // ------------------------------------------------------------------ Kacheln

        _pnKacheln() {
            const werte = bn()?.einstellungen?.() || {};
            const materialYou = Boolean(ns()?.getSetting?.('materialYouEnabled', false));
            const desktop = this.dtEinstellungen?.() || {};
            const wecker = this.weckerZeit();
            const setzen = key => () => bn()?.setEinstellung?.(key, !werte[key]);
            return [
                { id: 'musik', icon: 'musik', titel: 'Jetzt läuft', an: werte.jetztLaeuft, unter: werte.jetztLaeuft ? 'Meldung an' : 'Meldung aus',
                  tipp: '„Jetzt läuft“-Meldung beim Songwechsel', los: setzen('jetztLaeuft') },
                { id: 'stille', icon: 'mond', titel: 'Nicht stören', an: werte.nichtStoeren, unter: werte.nichtStoeren ? 'an · still in den Verlauf' : 'aus',
                  tipp: 'Meldungen landen still im Verlauf – Downloads und der Wecker kommen trotzdem durch', los: setzen('nichtStoeren') },
                { id: 'material', icon: 'palette', titel: 'Material You', an: materialYou, unter: materialYou ? 'Farben vom Hintergrund' : 'aus',
                  tipp: 'Farben aus dem Hintergrund', los: () => ns()?.setMaterialYouEnabled?.(!materialYou) },
                { id: 'zerbrechen', icon: 'glas', titel: 'Zerbrechen', an: werte.zerbrechen, unter: werte.zerbrechen ? 'beim harten Wurf' : 'aus',
                  tipp: 'Hart geworfene Meldungen können am Rand zerspringen', los: setzen('zerbrechen') },
                { id: 'storyboard', icon: 'funkeln', titel: 'Storyboard', an: desktop.lebendig, unter: desktop.lebendig ? 'Hintergrund' : 'aus',
                  tipp: 'Lebendiger Desktop: Storyboard der laufenden Map als Hintergrund', los: () => this.dtSetzen?.('lebendig', !desktop.lebendig) },
                { id: 'wecker', icon: 'wecker', titel: 'Wecker', an: Boolean(wecker), unter: wecker ? `${wecker} Uhr` : 'keiner',
                  tipp: 'Wecker stellen', los: () => this._pnWeckerZeigen(), offen: true }
            ];
        },

        // ------------------------------------------------------------------ Aufbau

        _pnBauen(panel) {
            const box = el('section', 'Orbit-pn');
            box.setAttribute('aria-label', 'Schnelleinstellungen');

            this.pnGitter = el('div', 'Orbit-pn-kacheln');

            // Wecker stellen
            this.pnWecker = el('form', 'Orbit-pn-wecker');
            this.pnWecker.hidden = true;
            const weckerText = el('label', '', 'Wecker um');
            this.pnWeckerZeit = el('input');
            this.pnWeckerZeit.type = 'time';
            this.pnWeckerZeit.required = true;
            weckerText.append(this.pnWeckerZeit);
            const stellen = el('button', 'Orbit-pn-knopf haupt', 'Stellen');
            stellen.type = 'submit';
            this.pnWeckerLoeschen = el('button', 'Orbit-pn-knopf', 'Löschen');
            this.pnWeckerLoeschen.type = 'button';
            this.pnWeckerLoeschen.addEventListener('click', () => {
                this.weckerStellen('');
                this.pnWecker.hidden = true;
                ton('menu-close');
            });
            this.pnWecker.append(weckerText, stellen, this.pnWeckerLoeschen);
            this.pnWecker.addEventListener('submit', event => {
                event.preventDefault();
                if (!this.pnWeckerZeit.value) return;
                this.weckerStellen(this.pnWeckerZeit.value);
                this.pnWecker.hidden = true;
                ton('notification-done');
            });
            this.pnWecker.addEventListener('keydown', event => {
                if (event.key !== 'Escape') return;
                event.stopPropagation();
                this.pnWecker.hidden = true;
                this.pnGitter.querySelector('[data-kachel="wecker"]')?.focus();
            });

            // Lautstärke
            const laut = el('div', 'Orbit-pn-laut');
            this.pnStumm = el('button', 'Orbit-pn-stumm');
            this.pnStumm.type = 'button';
            this.pnStumm.addEventListener('click', () => {
                const jetzt = ns()?.audioSetting?.('musicVolume') ?? 60;
                if (jetzt > 0) {
                    this._pnVorStumm = jetzt;
                    this._pnLautSetzen(0);
                } else {
                    this._pnLautSetzen(this._pnVorStumm || ns()?.AUDIO_DEFAULTS?.musicVolume || 60);
                }
                ton('default-select');
            });
            this.pnRegler = el('input', 'Orbit-pn-regler');
            this.pnRegler.type = 'range';
            this.pnRegler.min = '0';
            this.pnRegler.max = '100';
            this.pnRegler.setAttribute('aria-label', 'Gesamtlautstärke');
            this.pnRegler.addEventListener('input', () => this._pnLautSetzen(Number(this.pnRegler.value)));
            this.pnLautWert = el('span', 'Orbit-pn-laut-wert');
            laut.append(this.pnStumm, this.pnRegler, this.pnLautWert);

            // Jetzt läuft
            this.pnMusik = el('div', 'Orbit-pn-musik');
            this.pnMusik.tabIndex = 0;
            this.pnMusik.setAttribute('role', 'button');
            this.pnCover = el('span', 'Orbit-pn-cover');
            this.pnCoverBild = el('img');
            this.pnCoverBild.alt = '';
            this.pnCover.append(this.pnCoverBild);
            const text = el('span', 'Orbit-pn-musik-text');
            this.pnTitel = el('b');
            this.pnTitel.dataset.lauftext = '';
            this.pnUnter = el('span');
            text.append(this.pnTitel, this.pnUnter);
            this.pnPlay = el('button', 'Orbit-pn-play');
            this.pnPlay.type = 'button';
            this.pnPlay.addEventListener('click', event => {
                event.stopPropagation();
                const player = mp();
                if (!player?.tracks?.length) return this._pnBuehne();
                if (player.currentIndex < 0) player.select(0, true);
                else player.togglePlayback?.();
                window.setTimeout(() => this._pnMusik(), 30);
            });
            const spur = el('i', 'Orbit-pn-spur');
            this.pnBalken = el('i');
            spur.append(this.pnBalken);
            this.pnMusik.append(this.pnCover, text, this.pnPlay, spur);
            this.pnMusik.addEventListener('click', () => this._pnBuehne());
            this.pnMusik.addEventListener('keydown', event => {
                if (event.target !== this.pnMusik || (event.key !== 'Enter' && event.key !== ' ')) return;
                event.preventDefault();
                this._pnBuehne();
            });

            box.append(this.pnGitter, this.pnWecker, laut, this.pnMusik);
            panel.prepend(box);
            this.pn = box;
        },

        _pnBuehne() {
            bn()?.panelUmschalten?.(false);
            if (this.buehneOeffnen) this.buehneOeffnen();
            else window.openMusikplayerPanel?.();
        },

        // ------------------------------------------------------------------ Anzeigen

        _pnRendern() {
            if (!this.pn) return;
            this._pnGitter();
            this._pnLaut();
            this._pnMusik();
        },

        _pnGitter() {
            const kacheln = this._pnKacheln();
            const signatur = kacheln.map(k => `${k.id}:${Boolean(k.an)}:${k.unter}`).join('|');
            if (signatur === this._pnSignatur) return;
            this._pnSignatur = signatur;
            const fokus = document.activeElement?.closest?.('[data-kachel]')?.dataset.kachel;
            this.pnGitter.replaceChildren();
            kacheln.forEach(kachel => {
                const knopf = el('button', `Orbit-pn-kachel${kachel.an ? ' an' : ''}`);
                knopf.type = 'button';
                knopf.dataset.kachel = kachel.id;
                knopf.title = kachel.tipp;
                if (kachel.offen) knopf.setAttribute('aria-haspopup', 'true');
                else knopf.setAttribute('aria-pressed', String(Boolean(kachel.an)));
                knopf.innerHTML = svg(kachel.icon);
                knopf.append(el('b', '', kachel.titel), el('small', '', kachel.unter));
                knopf.addEventListener('click', () => {
                    kachel.los();
                    if (!kachel.offen) ton('default-select');
                    this._pnGitter();
                });
                this.pnGitter.append(knopf);
            });
            if (fokus) this.pnGitter.querySelector(`[data-kachel="${fokus}"]`)?.focus({ preventScroll: true });
        },

        _pnLaut() {
            const wert = Math.round(ns()?.audioSetting?.('musicVolume') ?? 60);
            if (document.activeElement !== this.pnRegler) this.pnRegler.value = String(wert);
            this.pnRegler.style.setProperty('--wert', `${wert}%`);
            this.pnLautWert.textContent = `${wert}%`;
            const art = wert === 0 ? 'stumm' : wert < 45 ? 'leise' : 'laut';
            if (this.pnStumm.dataset.art !== art) {
                this.pnStumm.dataset.art = art;
                this.pnStumm.innerHTML = svg(art);
            }
            const label = wert === 0 ? 'Ton wieder an' : 'Stumm schalten';
            this.pnStumm.setAttribute('aria-label', label);
            this.pnStumm.title = label;
        },

        _pnLautSetzen(wert) {
            const v = Math.max(0, Math.min(100, Math.round(wert)));
            ns()?.setSetting?.('musicVolume', v);
            mp()?.updateVolume?.();
            window.dispatchEvent(new CustomEvent('astrie-volume-change', { detail: { key: 'musicVolume', value: v } }));
            // Regler in den Einstellungen mitziehen, falls sie offen sind
            const regler = document.getElementById('Musik-volume-id');
            if (regler) {
                regler.value = String(v);
                const ausgabe = regler.parentElement?.querySelector('p span');
                if (ausgabe) ausgabe.textContent = `${v}%`;
            }
            this.pnRegler.value = String(v);
            this._pnLaut();
        },

        _pnMusik() {
            const player = mp();
            const track = player?.tracks?.[player.currentIndex] || null;
            const audio = player?.audio;
            const spielt = Boolean(track && audio && !audio.paused);
            this.pnMusik.classList.toggle('leer', !track);
            this.pnMusik.classList.toggle('spielt', spielt);
            const titel = track?.title || 'Gerade läuft nichts';
            if (this.pnTitel.textContent !== titel) this.pnTitel.textContent = titel;
            const unter = track
                ? `${track.artist || 'Unbekannt'} · ${zeit(audio?.currentTime)} / ${zeit(audio?.duration)}`
                : (player?.tracks?.length ? 'Klick auf ▶ oder öffne die Bühne' : 'Öffne die Bühne und lade Musik hoch');
            if (this.pnUnter.textContent !== unter) this.pnUnter.textContent = unter;
            const d = audio?.duration;
            this.pnBalken.style.transform = `scaleX(${track && d ? Math.min(1, (audio.currentTime || 0) / d) : 0})`;
            const cover = track ? (player.coverArtUrl || '') : '';
            if (this.pnCoverBild.getAttribute('src') !== cover) {
                if (cover) this.pnCoverBild.src = cover;
                else this.pnCoverBild.removeAttribute('src');
            }
            this.pnCover.classList.toggle('ohne', !cover);
            const art = spielt ? 'pause' : 'play';
            if (this.pnPlay.dataset.art !== art) {
                this.pnPlay.dataset.art = art;
                this.pnPlay.innerHTML = svg(art);
            }
            this.pnPlay.setAttribute('aria-label', spielt ? 'Pausieren' : 'Abspielen');
            this.pnMusik.setAttribute('aria-label', track ? `${titel} – Bühne öffnen` : 'Bühne öffnen');
            this.pnMusik.title = 'Bühne öffnen';
        },

        _pnOffen(offen) {
            window.clearInterval(this._pnTakt);
            if (!offen || !this.aktiv) {
                if (this.pnWecker) this.pnWecker.hidden = true;
                return;
            }
            const panel = document.querySelector('.Bn-panel');
            if (!panel) return;
            if (!this.pn || !panel.contains(this.pn)) this._pnBauen(panel);
            this._pnSignatur = '';
            this._pnRendern();
            this._pnTakt = window.setInterval(() => {
                if (!bn()?.panelOffen?.() || !this.aktiv) return this._pnOffen(false);
                this._pnRendern();
            }, 500);
        },

        // ------------------------------------------------------------------ Wecker

        weckerZeit() {
            const w = ns()?.getSetting?.(this.WECKER_EINSTELLUNG, null);
            return typeof w?.zeit === 'string' && /^\d\d:\d\d$/.test(w.zeit) ? w.zeit : '';
        },

        /** Nächster Zeitpunkt für HH:MM (heute, sonst morgen). */
        _weckerZiel(hhmm, ab = Date.now()) {
            const [h, m] = hhmm.split(':').map(Number);
            const ziel = new Date(ab);
            ziel.setHours(h, m, 0, 0);
            if (ziel.getTime() <= ab) ziel.setDate(ziel.getDate() + 1);
            return ziel.getTime();
        },

        weckerStellen(hhmm, ziel = null) {
            const gueltig = typeof hhmm === 'string' && /^\d\d:\d\d$/.test(hhmm);
            ns()?.setSetting?.(this.WECKER_EINSTELLUNG, gueltig ? { zeit: hhmm, ziel: ziel ?? this._weckerZiel(hhmm) } : null);
            this._weckerPlanen();
            if (this.pn) this._pnGitter();
        },

        _pnWeckerZeigen() {
            const zu = !this.pnWecker.hidden;
            this.pnWecker.hidden = zu;
            ton(zu ? 'menu-close' : 'menu-open');
            if (zu) return;
            const gestellt = this.weckerZeit();
            const bald = new Date(Date.now() + 60 * 60 * 1000);
            this.pnWeckerZeit.value = gestellt || `${zwei(bald.getHours())}:${zwei(bald.getMinutes())}`;
            this.pnWeckerLoeschen.hidden = !gestellt;
            this.pnWeckerZeit.focus();
        },

        _weckerPlanen() {
            window.clearInterval(this._weckerTimer);
            this._weckerTimer = 0;
            if (!this.weckerZeit()) return;
            this._weckerTimer = window.setInterval(() => this._weckerPruefen(), 5000);
            this._weckerPruefen();
        },

        _weckerPruefen() {
            const w = ns()?.getSetting?.(this.WECKER_EINSTELLUNG, null);
            const hhmm = this.weckerZeit();
            if (!hhmm) return this._weckerPlanen();
            const ziel = Number(w.ziel) || this._weckerZiel(hhmm);
            if (Date.now() < ziel) return;
            // Mehr als 10 Minuten verpasst (AstrieOS war zu): still verwerfen statt nachträglich zu klingeln.
            if (Date.now() - ziel > 10 * 60 * 1000) {
                bn()?.zeigen?.({ titel: 'Wecker verpasst', text: `Der Wecker für ${hhmm} Uhr hat geklingelt, als AstrieOS zu war.`, typ: 'info', quelle: 'Orbit · Wecker', ton: false });
                return this.weckerStellen('');
            }
            this.weckerStellen('');
            this._weckerKlingeln(hhmm);
        },

        _weckerKlingeln(hhmm) {
            window.clearInterval(this._weckerTon);
            let mal = 0;
            const klingeln = () => {
                ton('notification-default');
                if (++mal >= 20) window.clearInterval(this._weckerTon);
            };
            klingeln();
            this._weckerTon = window.setInterval(klingeln, 1500);
            const stopp = () => window.clearInterval(this._weckerTon);
            bn()?.zeigen?.({
                id: 'orbit-wecker',
                titel: 'Wecker',
                text: `Es ist ${hhmm} Uhr.`,
                typ: 'info',
                quelle: 'Orbit · Wecker',
                wichtig: true,
                ton: false,
                dauer: 0,
                aktionen: [
                    { text: 'Aus', primaer: true, run: stopp },
                    { text: '5 Min. später', run: () => {
                        stopp();
                        const spaeter = new Date(Date.now() + 5 * 60 * 1000);
                        this.weckerStellen(`${zwei(spaeter.getHours())}:${zwei(spaeter.getMinutes())}`, spaeter.getTime());
                    } }
                ]
            });
        }
    });

    // ------------------------------------------------------------------ Einhängen

    const einhaengen = () => {
        const b = bn();
        if (!b || b._orbitPanel) return;
        b._orbitPanel = true;
        const umschalten = b.panelUmschalten;
        b.panelUmschalten = function (offen) {
            umschalten.call(this, offen);
            Orbit._pnOffen(this.panelOffen());
        };
    };
    einhaengen();
    document.addEventListener('DOMContentLoaded', einhaengen, { once: true });

    // Kern-Befehle
    const befehle = Orbit._befehle;
    Orbit._befehle = function () {
        const werte = bn()?.einstellungen?.() || {};
        const wecker = this.weckerZeit();
        const panel = () => { if (!bn()?.panelOffen?.()) window.placeholder_notifield?.(); };
        return [
            ...befehle.call(this),
            { titel: `Nicht stören ${werte.nichtStoeren ? 'ausschalten' : 'einschalten'}`, unter: 'Meldungen still in den Verlauf', icon: '/Res/Bild/Icon/Topbar/notifications_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
              worte: 'nicht stören ruhe still dnd fokus stumm meldungen', wert: werte.nichtStoeren ? 'an' : 'aus', los: () => bn()?.setEinstellung?.('nichtStoeren', !werte.nichtStoeren) },
            { titel: wecker ? `Wecker ändern (${wecker} Uhr)` : 'Wecker stellen', unter: 'Schnell-Panel an der Glocke', icon: '/Res/Bild/Icon/Topbar/alarm_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
              worte: 'wecker alarm timer uhr erinnerung aufwachen', los: () => { panel(); window.setTimeout(() => { if (this.pnWecker?.hidden) this._pnWeckerZeigen(); }, 60); } },
            { titel: 'Schnelleinstellungen', unter: 'Kacheln, Lautstärke und Benachrichtigungen', icon: '/Res/Bild/Icon/EInstellungen/volume_up_24dp_FFFFFF_FILL1_wght400_GRAD0_opsz24.svg',
              worte: 'schnell panel kacheln lautstärke volume quick settings', los: panel }
        ];
    };

    // Glocke zeigt „Nicht stören“
    const glockeTipp = () => {
        const glocke = document.querySelector('.Orbit-glocke');
        if (!glocke) return;
        const still = Boolean(bn()?.einstellungen?.().nichtStoeren);
        glocke.dataset.tipp = still ? 'Benachrichtigungen · Nicht stören' : 'Benachrichtigungen';
        glocke.setAttribute('aria-label', glocke.dataset.tipp);
    };
    window.addEventListener('astrie-benachrichtigung-einstellung', () => {
        glockeTipp();
        if (Orbit.pn && bn()?.panelOffen?.()) Orbit._pnGitter();
    });
    window.addEventListener('astrie-orbit', glockeTipp);

    const anwenden = Orbit.anwenden;
    Orbit.anwenden = function (modus) {
        anwenden.call(this, modus);
        glockeTipp();
        if (!this.aktiv) this._pnOffen(false);
        else if (bn()?.panelOffen?.()) this._pnOffen(true);
    };

    // Wecker läuft unabhängig vom Desktop-Manager (Einstellungen sind pro Konto)
    window.addEventListener('astrie-account-changed', () => Orbit._weckerPlanen());
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => Orbit._weckerPlanen(), { once: true });
    else Orbit._weckerPlanen();
})();
