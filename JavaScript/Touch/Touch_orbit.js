/* Touch-Design „Orbit Touch“ (Design 1 der Handy-Entwürfe) – der Orbit-Desktop für den Daumen.
 * Glas & Licht: dunkle Glas-Karten über dem Hintergrund, Akzent aus Material You bzw. der Kontofarbe.
 *
 * Startseite:
 *   ← →  seitlich wischen       Sternbild wechseln (dieselben Sternbilder wie am Orbit-Desktop)
 *   ↓    von oben ziehen        Glocken-Panel (Schnelleinstellungen + Mitteilungen)
 *   ↑    hochwischen            alle Apps
 *   Kern antippen / hochwischen Suche nach Apps, Beatmaps, Dateien
 *   Griff unten hochziehen      Fenster-Übersicht (auch: in einer App den Heimbalken weit hochziehen)
 * Übersicht:
 *   Karte antippen = öffnen, seitlich wischen = blättern,
 *   nach unten werfen = schließen, auf ein Sternbild (oder „+“) werfen = dorthin verschieben,
 *   halten = Teilen: danach eine zweite Karte antippen → beide Apps übereinander (Touch.teilen).
 *
 * Baut auf „Re-ive! Material“ auf (Touch_material.js): Schnelleinstellungen, App-Liste, Suche und
 * Design-Wahl sind dieselben, nur im dunklen Glas-Look (Touch_orbit.css legt die --tm-* Farben um). */
(() => {
    const M = window.TouchMaterial;
    if (!M) return;
    const T = () => window.Touch;
    const O = () => window.Orbit;
    const wm = () => window.WindowManager;

    const SVG = {
        zurueck: 'M6 6h2v12H6zm3.5 6 8.5 6V6z',
        vor: 'M6 18l8.5-6L6 6zM16 6h2v12h-2z',
        play: 'M8 5.1v13.8a1 1 0 0 0 1.5.8l10.7-6.9a1 1 0 0 0 0-1.6L9.5 4.3A1 1 0 0 0 8 5.1',
        pause: 'M6.5 5h3.2v14H6.5zm7.8 0h3.2v14h-3.2z',
        wlan: 'M12 20.5 1 9.3a15.6 15.6 0 0 1 22 0z',
        offline: 'M12 20.5 1 9.3a15.6 15.6 0 0 1 22 0zm0-3.3 7.5-7.6a12 12 0 0 0-15 0z',
        balken: 'M2 17h3v4H2zm5-4h3v8H7zm5-4h3v12h-3zm5-5h3v17h-3z',
        x: 'M6.4 19 5 17.6l5.6-5.6L5 6.4 6.4 5l5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6z',
        plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
        stern: 'M12 2.5l1.9 6.2 6.6.1-5.3 3.9 2 6.3-5.2-3.9-5.2 3.9 2-6.3-5.3-3.9 6.6-.1z'
    };
    // Leiste unten: zwei Apps links, der Kern, zwei Apps rechts (wie im Mockup)
    const LEISTE = ['datein', 'browser', null, 'mediaplayer', 'einstellungen'];
    const WELLE = 22;
    const MAX_SB = 9;

    const el = (tag, klasse, text) => {
        const node = document.createElement(tag);
        if (klasse) node.className = klasse;
        if (text != null) node.textContent = text;
        return node;
    };
    const svg = name => {
        const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        s.setAttribute('viewBox', '0 0 24 24');
        s.setAttribute('aria-hidden', 'true');
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', SVG[name] || name);
        s.append(p);
        return s;
    };
    const maske = url => {
        const i = el('i', 'Tm-maske');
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
    /** Gleichbleibende „Wellenform“ pro Lied (aus dem Titel), solange nichts spielt. */
    const form = text => {
        let h = 2166136261;
        for (const z of String(text || '')) h = Math.imul(h ^ z.charCodeAt(0), 16777619);
        return Array.from({ length: WELLE }, (_, i) => {
            h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
            const zufall = ((h >>> 0) % 1000) / 1000;
            const bogen = Math.sin((i / (WELLE - 1)) * Math.PI);
            return 0.22 + 0.5 * bogen * (0.5 + zufall * 0.5) + zufall * 0.25;
        });
    };

    const OrbitTouch = Object.assign(Object.create(M), {
        root: null,
        schnell: null,
        schublade: null,
        designBlatt: null,
        ueber: null,
        _timer: 0,
        _akku: null,
        _dimmer: null,

        // ------------------------------------------------------------------ An / Aus (von Touch.js)

        an() {
            M.an.call(this);
            this._sbStart();
            this._sterneZeigen();
            window.OrbitTakt?.pruefen?.();
            this._welleSchleife();
        },

        aus() {
            this.uebersichtZu(true);
            this._welleStopp();
            M.aus.call(this);
            window.OrbitTakt?.pruefen?.();
        },

        heim() {
            this.uebersichtZu(true);
            M.heim.call(this);
        },

        appOffen(offen) {
            if (offen) this.uebersichtZu(true);
            M.appOffen.call(this, offen);
            if (offen) this._welleStopp();
            else this._welleSchleife();
            window.OrbitTakt?.pruefen?.();
        },

        zurueck() {
            if (this._teilenVon) { this._teilenAbbrechen(); return true; }
            if (this.ueber) { this.uebersichtZu(); return true; }
            return M.zurueck.call(this);
        },

        // ------------------------------------------------------------------ Sternbilder (aus Orbit_sternbilder.js)

        _sb() {
            const o = O();
            if (!o?._sbLaden) return null;
            if (!o.sb) o._sbInit?.();
            return o.sb;
        },

        _sbStart() {
            if (this._sbGestartet) return;
            this._sbGestartet = true;
            // Neue Apps landen im aktiven Sternbild – auch wenn am Desktop gerade nicht Orbit läuft
            window.addEventListener('astrie-window-opened', event => {
                if (T()?.design === 'orbit' && event.detail?.id) O()?._sbVon?.(event.detail.id);
            });
            window.addEventListener('astrie-window-closed', () => { if (this.ueber) this._ueberRendern(); });
            window.addEventListener('astrie-account-changed', () => this._sterneZeigen());
        },

        _sbFenster(sbId) {
            const o = O();
            return Object.values(wm()?.windows || {}).filter(win => !o?._sbVon || o._sbVon(win.id) === sbId);
        },

        _sbWechseln(id) {
            const o = O();
            const sb = this._sb();
            if (!sb || !o.sternbild(id) || id === sb.aktiv) return false;
            const liste = sb.liste;
            const richtung = liste.findIndex(x => x.id === id) > liste.findIndex(x => x.id === sb.aktiv) ? 1 : -1;
            if (o.aktiv) o.sternbildWechseln(id, { fokus: false });
            else { sb.aktiv = id; o._sbSpeichern(); }
            ton('default-select');
            this._sterneZeigen(true);
            if (this.ueber) this._ueberRendern();
            const a = this._anim();
            if (a && !this.ueber) {
                this.seite.animate([
                    { transform: `translateX(${richtung * 40}px)`, opacity: 0.4 },
                    { transform: 'none', opacity: 1 }
                ], { duration: 280 * a.faktor, easing: a.kurve });
            }
            return true;
        },

        _sbSchritt(richtung) {
            const sb = this._sb();
            if (!sb) return;
            const i = sb.liste.findIndex(x => x.id === sb.aktiv);
            const ziel = sb.liste[i + richtung];
            if (ziel) this._sbWechseln(ziel.id);
            else this._anstossen(richtung);
        },

        /** Am Rand: kurz federn statt wechseln. */
        _anstossen(richtung) {
            const a = this._anim();
            if (!a) return;
            this.seite.animate([
                { transform: 'none' }, { transform: `translateX(${-richtung * 14}px)` }, { transform: 'none' }
            ], { duration: 260, easing: 'ease-out' });
        },

        _verschieben(fensterId, sbId) {
            const o = O();
            if (!o?.sternbild?.(sbId)) return false;
            if (o.aktiv) return o.fensterVerschieben(fensterId, sbId);
            if (o._sbVon(fensterId) === sbId) return false;
            o._zuordnen(fensterId, sbId);
            return true;
        },

        _neuesSternbild() {
            const o = O();
            const sb = this._sb();
            if (!sb || sb.liste.length >= MAX_SB) return null;
            const aktiv = sb.aktiv;
            const neu = o.neuesSternbild({ umbenennen: false });
            // In der Übersicht bleibt man im alten Sternbild
            if (neu && o.aktiv && aktiv !== neu.id) o.sternbildWechseln(aktiv, { fokus: false });
            return neu;
        },

        _sterneZeigen(name = false) {
            if (!this.sterne) return;
            const sb = this._sb();
            const liste = sb?.liste || [];
            this.sterne.replaceChildren(...liste.map(x => {
                const punkt = el('span', x.id === sb.aktiv ? 'an' : '');
                punkt.title = x.name;
                return punkt;
            }));
            this.sterne.hidden = liste.length < 2;
            const aktiv = liste.find(x => x.id === sb?.aktiv);
            this.sbName.textContent = aktiv ? `✦ ${aktiv.name}` : '';
            if (name && aktiv) {
                this.sbName.classList.remove('zeigen');
                void this.sbName.offsetWidth;
                this.sbName.classList.add('zeigen');
            }
        },

        // ------------------------------------------------------------------ Startseite

        _bauen() {
            const root = el('div', 'To');
            root.hidden = true;

            // Hintergrund: Desktop-Bild/-Video (Touch & Handy › Startseite) und darüber Licht + Sterne
            const hg = el('div', 'Tm-hg To-hg');
            this.hgBild = el('img');
            this.hgBild.alt = '';
            this.hgBild.decoding = 'async';
            this.hgVideo = el('video');
            Object.assign(this.hgVideo, { muted: true, loop: true, playsInline: true, autoplay: true });
            this.hgVideo.setAttribute('muted', '');
            this.hgVideo.setAttribute('playsinline', '');
            hg.append(this.hgBild, this.hgVideo);
            const licht = el('div', 'To-licht');

            const status = el('div', 'To-status');
            this.uhr = el('span');
            const rechts = el('span', 'To-status-rechts');
            this.netzIcon = svg('wlan');
            this.akkuText = el('span');
            rechts.append(svg('balken'), this.netzIcon, this.akkuText);
            status.append(this.uhr, rechts);

            const seite = el('div', 'To-seite');
            this.seite = seite;

            const oben = el('div', 'To-oben');
            this.sterne = el('div', 'To-sterne');
            this.sterne.setAttribute('aria-hidden', 'true');
            this.sbName = el('div', 'To-sb-name');
            const blick = el('div', 'To-uhr');
            this.grossUhr = el('b');
            this.datum = el('span');
            blick.append(this.grossUhr, this.datum);
            oben.append(this.sterne, this.sbName, blick);

            // Läuft gerade
            this.laeuft = el('div', 'To-karte To-laeuft');
            this.laeuft.setAttribute('role', 'button');
            this.laeuft.tabIndex = 0;
            const kopf = el('div', 'To-laeuft-kopf');
            this.cover = el('div', 'To-cover');
            const text = el('div', 'To-laeuft-text');
            this.lKopf = el('small');
            this.titel = el('h3');
            this.lInfo = el('small');
            text.append(this.lKopf, this.titel, this.lInfo);
            kopf.append(this.cover, text);
            this.welle = el('div', 'To-welle');
            this.welle.setAttribute('aria-hidden', 'true');
            this.balken = Array.from({ length: WELLE }, () => el('i'));
            this.welle.append(...this.balken);
            const knoepfe = el('div', 'To-knoepfe');
            const zurueck = knopf('To-sprung', 'Vorheriges Lied');
            zurueck.append(svg('zurueck'));
            this.pp = knopf('To-pp', 'Abspielen / Pause');
            const vor = knopf('To-sprung', 'Nächstes Lied');
            vor.append(svg('vor'));
            zurueck.addEventListener('click', event => { event.stopPropagation(); this._springen(-1); });
            vor.addEventListener('click', event => { event.stopPropagation(); this._springen(1); });
            this.pp.addEventListener('click', event => { event.stopPropagation(); this._abspielenPause(); });
            knoepfe.append(zurueck, this.pp, vor);
            this.laeuft.append(kopf, this.welle, knoepfe);
            this.laeuft.addEventListener('click', () => this._appStarten({ ...this._app('mediaplayer'), los: () => window.openMusikSpieler?.() }, this.cover));
            this.laeuft.addEventListener('keydown', event => {
                if (event.target === this.laeuft && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); this._appStarten({ ...this._app('mediaplayer'), los: () => window.openMusikSpieler?.() }, this.cover); }
            });

            // Zwei Widgets
            const widgets = el('div', 'To-widgets');
            this.wErfolge = knopf('To-karte To-w');
            this.wErfolge.addEventListener('click', () => this._appStarten(this._app('erfolge'), this.wErfolge));
            this.wMeldung = knopf('To-karte To-w');
            this.wMeldung.addEventListener('click', () => this.schnellAuf());
            widgets.append(this.wErfolge, this.wMeldung);

            const studio = el('div', 'As-handy-platz');   // Astrie Studio
            studio.hidden = true;
            seite.append(oben, this.laeuft, studio, widgets);

            // Leiste mit Kern
            this.leiste = el('div', 'To-karte To-leiste');
            this.kern = knopf('To-kern', 'Kern – Suche (hochwischen oder antippen)');
            this.kern.append(el('span', 'To-kern-licht'));

            const griff = el('div', 'To-griff');
            griff.setAttribute('role', 'button');
            griff.tabIndex = 0;
            griff.setAttribute('aria-label', 'Alle offenen Apps');
            griff.append(el('i'));

            root.append(hg, licht, status, seite, this.leiste, griff);

            // Gesten
            const eigene = event => Boolean(event.target.closest('.To-kern, .To-griff, .To-knoepfe'));
            T().wischen(root, {
                richtung: 'runter', schwelle: 90, abbrechen: eigene,
                beiStart: () => this._schnellBauen(),
                beiZug: weg => this._schnellZiehen(weg),
                beiEnde: geschafft => (geschafft ? this.schnellAuf() : this.schnellZu(true))
            });
            T().wischen(root, {
                richtung: 'hoch', schwelle: 90, abbrechen: eigene,
                beiStart: () => this._schubladeBauen(),
                beiZug: weg => this._schubladeZiehen(weg),
                beiEnde: geschafft => (geschafft ? this.schubladeAuf() : this.schubladeZu(true))
            });
            T().wischen(root, {
                richtung: 'seite', schwelle: 60, abbrechen: eigene,
                beiZug: (weg, dx) => { seite.style.transition = 'none'; seite.style.transform = `translateX(${dx * 0.35}px)`; },
                beiEnde: (geschafft, weg, tempo, dx) => {
                    seite.style.removeProperty('transition');
                    seite.style.removeProperty('transform');
                    if (geschafft) this._sbSchritt(dx < 0 ? 1 : -1);
                }
            });
            T().wischen(this.kern, {
                richtung: 'hoch', schwelle: 60,
                beiStart: () => this._schubladeBauen(),
                beiZug: weg => this._schubladeZiehen(weg),
                beiEnde: geschafft => (geschafft ? this.schubladeAuf({ suchen: true }) : this.schubladeZu(true)),
                beiTipp: () => { this._kernTippen(); }
            });
            this.kern.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this._kernTippen(); }
            });
            T().wischen(griff, {
                richtung: 'hoch', schwelle: 50,
                beiZug: weg => griff.style.setProperty('--zug', `${Math.min(weg, 120)}px`),
                beiEnde: geschafft => { griff.style.removeProperty('--zug'); if (geschafft) this.uebersicht(); },
                beiTipp: () => this.uebersicht()
            });
            griff.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this.uebersicht(); }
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
            window.addEventListener('astrie-animationen', () => this._welleSchleife());
        },

        _kernTippen() {
            const a = this._anim();
            if (a) this.kern.animate([{ scale: 1 }, { scale: 0.86 }, { scale: 1 }], { duration: 260 * a.faktor, easing: a.kurve });
            this.schubladeAuf({ suchen: true });
        },

        _leisteApp(app) {
            const b = knopf('To-app', app.name);
            const bild = el('span', 'To-app-bild');
            if (app.farbig) {
                const img = el('img');
                img.src = app.icon;
                img.alt = '';
                bild.append(img);
            } else {
                bild.append(maske(app.icon));
            }
            b.append(bild);
            b.addEventListener('click', () => this._appStarten(app, bild));
            return b;
        },

        aktualisieren() {
            if (!this.root || this.root.hidden) return;
            window.Studio?._handyZeichnen?.();
            const apps = this._apps();
            this.leiste.replaceChildren(...LEISTE.map(id => {
                if (!id) return this.kern;
                const app = apps.find(x => x.id === id);
                return app ? this._leisteApp(app) : el('span', 'To-app leer');
            }));

            // Fortschritte
            const snap = window.UserStatus?.snapshot?.();
            const frei = snap?.unlockedCount || 0;
            const gesamt = snap?.totalCount || 0;
            const balken = el('span', 'To-w-balken');
            const fuellung = el('i');
            fuellung.style.width = `${gesamt ? Math.round(frei / gesamt * 100) : 0}%`;
            balken.append(fuellung);
            this.wErfolge.replaceChildren(el('small', null, 'Fortschritte'), el('b', null, gesamt ? `${frei} / ${gesamt}` : String(frei)), balken);
            this.wErfolge.setAttribute('aria-label', `Fortschritte: ${frei} von ${gesamt}`);

            // Mitteilungen (öffnet das Glocken-Panel)
            const bn = window.Benachrichtigungen;
            const neu = bn?.ungelesen?.() || 0;
            const letzte = bn?.verlauf?.[0];
            this.wMeldung.replaceChildren(
                el('small', null, 'Mitteilungen'),
                el('b', null, neu ? `${neu} neu` : 'Alles ruhig'),
                el('small', 'To-w-zeile', letzte ? letzte.titel : 'Nichts Neues')
            );
            this.wMeldung.classList.toggle('neu', neu > 0);
            this._sterneZeigen();
            this._takt();
        },

        /** Jede Sekunde: Uhr, Netz, Akku und „Läuft gerade“. */
        _takt() {
            if (!this.root || this.root.hidden) return;
            const jetzt = new Date();
            const hm = jetzt.toLocaleTimeString((window.Sprache?.locale || 'de-DE'), { hour: '2-digit', minute: '2-digit' });
            if (this.uhr.textContent !== hm) {
                this.uhr.textContent = hm;
                this.grossUhr.textContent = hm;
            }
            const datum = jetzt.toLocaleDateString((window.Sprache?.locale || 'de-DE'), { weekday: 'long', day: 'numeric', month: 'long' });
            if (this.datum.textContent !== datum) this.datum.textContent = datum;
            const online = navigator.onLine !== false;
            this.netzIcon.querySelector('path').setAttribute('d', SVG[online ? 'wlan' : 'offline']);
            this.netzIcon.classList.toggle('aus', !online);
            const akku = this._akku ? `${Math.round(this._akku.level * 100)} %` : '';
            if (this.akkuText.textContent !== akku) this.akkuText.textContent = akku;
            this._jetztLaeuft();
            if (this.schnell?.classList.contains('ist-offen')) this._schnellTakt();
        },

        _jetztLaeuft() {
            const lied = window.Menue?._lied?.();
            const mp = window.Mediaplayer;
            const track = mp?.tracks?.[mp?.currentIndex];
            this.laeuft.classList.toggle('leer', !lied);
            const setzen = (knoten, wert) => { if (knoten.textContent !== wert) knoten.textContent = wert; };
            if (!lied) {
                setzen(this.lKopf, 'Mediaplayer');
                setzen(this.titel, 'Nichts läuft');
                setzen(this.lInfo, 'Tippen, um Musik auszusuchen');
                this.cover.style.removeProperty('background-image');
                this._coverWert = '';
                this._formFuer('');
                this._ppSymbol('play');
                return;
            }
            const audio = mp?.audio;
            const osu = track?.type === 'osu' || Boolean(track?.beatmap);
            setzen(this.lKopf, `${lied.pause ? 'Pausiert' : 'Läuft gerade'} · ${osu ? 'Beatmap' : (track?.artist || 'Musik')}`);
            setzen(this.titel, lied.titel);
            setzen(this.lInfo, this._liedInfo(track, audio));
            const cover = lied.cover ? `url("${String(lied.cover).replace(/["\\\n\r]/g, '')}")` : '';
            if (this._coverWert !== cover) {
                this._coverWert = cover;
                if (cover) this.cover.style.backgroundImage = cover;
                else this.cover.style.removeProperty('background-image');
            }
            this._formFuer(lied.titel);
            this._ppSymbol(lied.pause ? 'play' : 'pause');
            this._anteil = lied.anteil || 0;
            if (lied.pause || !this._welleLaeuft) this._welleMalen(null);
            if (!lied.pause) this._welleSchleife();
        },

        /** „180 BPM · Kiai in 0:12“ bei Beatmaps, sonst Künstler und Zeit. */
        _liedInfo(track, audio) {
            const ms = (audio?.currentTime || 0) * 1000;
            const timeline = track?.beatmap && window.Osu?.timelineFor ? Osu.timelineFor(track.beatmap) : null;
            if (timeline?.length) {
                const p = Osu._stateAt(timeline, ms);
                const teile = [];
                if (p?.beatLength > 0) teile.push(`${Math.round(60000 / p.beatLength)} BPM`);
                if (p?.kiai) teile.push('Kiai!');
                else {
                    const naechste = timeline.find(x => x.time > ms && x.kiai);
                    if (naechste) teile.push(`Kiai in ${zeit((naechste.time - ms) / 1000)}`);
                }
                this._kiai = Boolean(p?.kiai);
                if (teile.length) return teile.join(' · ');
            }
            this._kiai = false;
            return `${zeit(audio?.currentTime)} / ${zeit(audio?.duration)}`;
        },

        _ppSymbol(symbol) {
            if (this.pp.dataset.symbol === symbol) return;
            this.pp.dataset.symbol = symbol;
            this.pp.replaceChildren(svg(symbol));
        },

        _springen(richtung) {
            const mp = window.Mediaplayer;
            if (!mp?.tracks?.length || !mp.step) { this._appStarten(this._app('mediaplayer'), this.cover); return; }
            mp.step(richtung);
            ton('default-select');
            window.setTimeout(() => this._jetztLaeuft(), 120);
        },

        // ------------------------------------------------------------------ Welle (Spektrum im „Läuft gerade“)

        _formFuer(titel) {
            if (this._formTitel === titel) return;
            this._formTitel = titel;
            this._form = form(titel || 'Re-ive!');
            this._welleMalen(null);
        },

        /** Balken zeichnen: gespielter Teil hell, im Kiai in der Akzentfarbe. */
        _welleMalen(spektrum) {
            if (!this._form) return;
            const gespielt = Math.round((this._anteil || 0) * WELLE);
            for (let i = 0; i < WELLE; i++) {
                let h = this._form[i];
                if (spektrum) {
                    // Bins logarithmisch verteilen: links Bass, rechts Höhen
                    const bin = Math.min(spektrum.length - 1, Math.floor(2 + Math.pow(i / WELLE, 1.6) * 120));
                    h = 0.18 + (spektrum[bin] / 255) * 0.82;
                }
                const b = this.balken[i];
                b.style.transform = `scaleY(${h.toFixed(3)})`;
                const klasse = i < gespielt ? (this._kiai ? 'k' : 'v') : '';
                if (b.className !== klasse) b.className = klasse;
            }
        },

        _welleSchleife() {
            const mp = window.Mediaplayer;
            const darf = this.root && !this.root.hidden && !T()?.appOffen?.() && this._anim()
                && mp?.audio && !mp.audio.paused && mp.analyser && document.visibilityState !== 'hidden';
            if (!darf) { this._welleStopp(); return; }
            if (this._welleLaeuft) return;
            this._welleLaeuft = true;
            if (!this._welleDaten || this._welleDaten.length !== mp.analyser.frequencyBinCount) this._welleDaten = new Uint8Array(mp.analyser.frequencyBinCount);
            let letzte = 0;
            const bild = jetzt => {
                if (!this._welleLaeuft) return;
                const a = window.Mediaplayer?.analyser;
                if (!a || window.Mediaplayer.audio?.paused || this.root.hidden || T()?.appOffen?.()) { this._welleStopp(); return; }
                // 30 Bilder pro Sekunde reichen für Balken (Akku)
                if (jetzt - letzte > 32) {
                    letzte = jetzt;
                    try { a.getByteFrequencyData(this._welleDaten); } catch { this._welleStopp(); return; }
                    this._welleMalen(this._welleDaten);
                }
                this._welleId = requestAnimationFrame(bild);
            };
            this._welleId = requestAnimationFrame(bild);
        },

        _welleStopp() {
            this._welleLaeuft = false;
            cancelAnimationFrame(this._welleId);
            if (this.root) this._welleMalen(null);
        },

        // ------------------------------------------------------------------ Animationen

        _heimAnimieren() {
            const a = this._anim();
            if (!a || !this.root || this.root.hidden) return;
            const teile = [...this.root.querySelectorAll('.To-uhr, .To-laeuft, .To-w, .To-leiste > *')];
            teile.forEach((teil, i) => teil.animate([
                { transform: 'translateY(20px) scale(.96)', opacity: 0 },
                { transform: 'none', opacity: 1 }
            ], { duration: 340 * a.faktor, delay: Math.min(i, 10) * a.versatz * 0.5, easing: a.kurve, fill: 'backwards' }));
            this.root.querySelector('.To-hg')?.animate([{ transform: 'scale(1.08)' }, { transform: 'none' }], { duration: 460 * a.faktor, easing: 'cubic-bezier(.2, .9, .25, 1)' });
            this.root.querySelector('.To-licht')?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 600, easing: 'ease-out' });
        },

        _seiteAnimieren(id) {
            if (T()?.design !== 'orbit') return;
            M._seiteAnimieren.call(this, id);
        },

        // ------------------------------------------------------------------ Fenster-Übersicht

        uebersicht() {
            if (!this.root || this.ueber) return;
            this.schnellZu(true);
            this.schubladeZu(true);
            this.designZu(true);
            const u = el('div', 'To-ueber');
            u.setAttribute('role', 'dialog');
            u.setAttribute('aria-label', 'Offene Apps und Sternbilder');
            const dunkel = el('div', 'To-dunkel');
            dunkel.addEventListener('click', () => (this._teilenVon ? this._teilenAbbrechen() : this.uebersichtZu()));
            this.sbReihe = el('div', 'To-sbreihe');
            this.stapel = el('div', 'To-stapel');
            this.stapel.addEventListener('click', event => { if (event.target === this.stapel) (this._teilenVon ? this._teilenAbbrechen() : this.uebersichtZu()); });
            this.ueberLeer = el('div', 'To-leer');
            const weg = el('div', 'To-weg');
            const wegKreis = el('b');
            wegKreis.append(svg('x'));
            weg.append(wegKreis, el('span', null, 'nach unten werfen = schließen'));
            this.wegZiel = weg;
            const hinweis = el('div', 'To-ueber-hinweis', 'Hochwerfen = in ein Sternbild · halten = teilen · daneben tippen = zurück');
            u.append(dunkel, this.sbReihe, this.stapel, this.ueberLeer, weg, hinweis);
            document.body.append(u);
            this.ueber = u;
            this.root.classList.add('ueber-offen');
            this._vorne = 0;
            this._ueberRendern();
            requestAnimationFrame(() => u.classList.add('ist-offen'));
            T().zurueckVormerken?.();
            ton('menu-open');
            const a = this._anim();
            if (a) {
                [...this.stapel.children].forEach((karte, i) => karte.animate([
                    { translate: '0 120px', opacity: 0 }, { translate: '0 0', opacity: 1 }
                ], { duration: 360 * a.faktor, delay: i * a.versatz, easing: a.kurve, fill: 'backwards' }));
                [...this.sbReihe.children].forEach((karte, i) => karte.animate([
                    { translate: '0 -24px', opacity: 0 }, { translate: '0 0', opacity: 1 }
                ], { duration: 300 * a.faktor, delay: i * a.versatz * 0.6, easing: a.kurve, fill: 'backwards' }));
            }
        },

        uebersichtZu(still = false) {
            const u = this.ueber;
            if (!u) return;
            this.ueber = null;
            this._teilenVon = null;
            this.root?.classList.remove('ueber-offen');
            if (still) { u.remove(); return; }
            u.classList.remove('ist-offen');
            window.setTimeout(() => u.remove(), 260);
            ton('menu-close');
        },

        _ueberRendern() {
            if (!this.ueber) return;
            if (this._teilenVon) this._teilenAbbrechen();
            const sb = this._sb();
            const liste = sb?.liste || [];
            // Sternbilder oben
            this.sbReihe.replaceChildren(...liste.map(x => {
                const k = knopf(`To-sbk${x.id === sb.aktiv ? ' an' : ''}`, `Sternbild ${x.name}`);
                k.dataset.id = x.id;
                const fenster = this._sbFenster(x.id);
                const mini = el('span', 'To-sbk-mini');
                mini.append(...fenster.slice(0, 4).map(() => el('i')));
                k.append(el('b', null, `✦ ${x.name}`), mini, el('small', null, fenster.length === 1 ? '1 App' : `${fenster.length} Apps`));
                k.addEventListener('click', () => { if (!this._zieht) this._sbWechseln(x.id); });
                return k;
            }));
            if (liste.length < MAX_SB) {
                const neu = knopf('To-sbk neu', 'Neues Sternbild');
                neu.dataset.id = 'neu';
                neu.append(svg('plus'));
                neu.addEventListener('click', () => {
                    if (this._zieht) return;
                    const s = this._neuesSternbild();
                    if (s) { this._ueberRendern(); ton('default-select'); }
                });
                this.sbReihe.append(neu);
            }
            this.sbReihe.querySelector('.an')?.scrollIntoView?.({ inline: 'center', block: 'nearest' });

            // Fenster des aktiven Sternbilds als Karten
            const fenster = this._sbFenster(sb?.aktiv);
            this._karten = fenster.map(win => this._karte(win));
            this.stapel.replaceChildren(...this._karten);
            this._vorne = Math.max(0, Math.min(this._vorne || 0, this._karten.length - 1));
            this._faechern();
            const aktiv = liste.find(x => x.id === sb?.aktiv);
            this.ueberLeer.textContent = fenster.length ? '' : `Keine offenen Apps in „${aktiv?.name || 'diesem Sternbild'}“`;
            this.ueberLeer.hidden = fenster.length > 0;
        },

        _karte(win) {
            const k = el('div', 'To-fkarte');
            k.dataset.id = win.id;
            k.setAttribute('role', 'button');
            k.setAttribute('aria-label', `${win.title} öffnen`);
            k.tabIndex = 0;
            const titel = el('div', 'To-fkarte-titel');
            if (win.icon) {
                const bild = el('span', 'To-fkarte-icon');
                bild.append(maske(win.icon));
                titel.append(bild);
            }
            titel.append(el('span', 'To-fkarte-name', win.title));
            const zu = knopf('To-fkarte-zu', `${win.title} schließen`);
            zu.append(svg('x'));
            zu.addEventListener('click', event => { event.stopPropagation(); this._kartenWurf(k, 0, window.innerHeight); });
            titel.append(zu);
            const inhalt = el('div', 'To-fkarte-inhalt');
            const gross = el('i', 'gross');
            if (win.icon) gross.append(maske(win.icon));
            inhalt.append(gross, el('i'), el('i', 'kurz'), el('i'), el('i', 'halb'));
            k.append(titel, inhalt);
            this._karteZiehen(k);
            k.addEventListener('keydown', event => {
                if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); this._karteOeffnen(k); }
                if (event.key === 'Delete') this._kartenWurf(k, 0, window.innerHeight);
            });
            return k;
        },

        /** Karten auffächern: die vordere in der Mitte, die Nachbarn gekippt dahinter. */
        _faechern(dx = 0) {
            const breite = Math.min(window.innerWidth * 0.6, 240);
            (this._karten || []).forEach((k, i) => {
                const rel = i - this._vorne + dx / (breite * 0.9);
                const betrag = Math.abs(rel);
                k.style.setProperty('--x', `${rel * breite * 0.62}px`);
                k.style.setProperty('--dreh', `${rel * 8 + (betrag < 0.5 ? 3 : 0)}deg`);
                k.style.setProperty('--gross', String(Math.max(0.7, 1 - betrag * 0.12)));
                k.style.opacity = String(Math.max(0, 1 - betrag * 0.5));
                k.style.zIndex = String(100 - Math.round(betrag * 10));
                k.style.visibility = betrag > 2.2 ? 'hidden' : '';
                k.classList.toggle('vorne', betrag < 0.5);
                k.tabIndex = betrag < 0.5 ? 0 : -1;
                k.setAttribute('aria-hidden', String(betrag >= 0.5));
            });
        },

        _karteZiehen(k) {
            let s = null;
            k.addEventListener('contextmenu', event => event.preventDefault());
            k.addEventListener('pointerdown', event => {
                if (event.button > 0 || event.target.closest('.To-fkarte-zu')) return;
                s = { x: event.clientX, y: event.clientY, t: performance.now(), id: event.pointerId, achse: null, punkte: [] };
                // Halten = Teilen (nur die vordere Karte, und nur solange sich der Finger nicht bewegt)
                if (k.classList.contains('vorne') && !this._teilenVon) {
                    const meins = s;
                    s.halten = window.setTimeout(() => {
                        if (s !== meins || meins.achse) return;
                        meins.gehalten = true;
                        this._teilenStart(k);
                    }, 480);
                }
            });
            k.addEventListener('pointermove', event => {
                if (!s || event.pointerId !== s.id) return;
                const dx = event.clientX - s.x;
                const dy = event.clientY - s.y;
                if (!s.achse) {
                    if (Math.hypot(dx, dy) < 8 || s.gehalten) return;
                    window.clearTimeout(s.halten);
                    s.achse = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
                    if (s.achse === 'y' && !k.classList.contains('vorne')) { s = null; return; }
                    try { k.setPointerCapture(event.pointerId); } catch {}
                    this._zieht = true;
                    k.classList.add('zieht');
                    this.stapel.classList.add('zieht');
                }
                s.punkte.push({ t: performance.now(), x: event.clientX, y: event.clientY });
                if (s.punkte.length > 5) s.punkte.shift();
                if (s.achse === 'x') {
                    this._faechern(dx);
                    return;
                }
                k.style.translate = `${dx}px ${dy}px`;
                k.style.rotate = `${dx * 0.06}deg`;
                this._zielMarkieren(event.clientX, event.clientY, dy);
            });
            const ende = event => {
                if (!s || event.pointerId !== s.id) return;
                const z = s;
                s = null;
                window.clearTimeout(z.halten);
                if (z.gehalten) return;
                k.classList.remove('zieht');
                this.stapel?.classList.remove('zieht');
                window.setTimeout(() => { this._zieht = false; }, 0);
                if (!z.achse) {
                    if (event.type === 'pointerup' && performance.now() - z.t < 500) {
                        if (this._teilenVon) this._teilenMit(k);
                        else if (k.classList.contains('vorne')) this._karteOeffnen(k);
                        else { this._vorne = this._karten.indexOf(k); this._faechern(); }
                    }
                    return;
                }
                const dx = event.clientX - z.x;
                const dy = event.clientY - z.y;
                const a = z.punkte[0];
                const b = z.punkte[z.punkte.length - 1];
                const dt = a && b && b.t > a.t ? b.t - a.t : 1;
                const vx = a && b ? (b.x - a.x) / dt : 0;
                const vy = a && b ? (b.y - a.y) / dt : 0;
                if (z.achse === 'x') {
                    const schritt = Math.abs(dx) > 60 || Math.abs(vx) > 0.5 ? (dx < 0 ? 1 : -1) : 0;
                    this._vorne = Math.max(0, Math.min(this._karten.length - 1, this._vorne + schritt));
                    this._faechern();
                    if (schritt) ton('default-hover');
                    return;
                }
                const ziel = this._zielMarkieren(event.clientX, event.clientY, dy, vy);
                this._zielMarkieren(-1, -1, 0);
                if (event.type !== 'pointerup') { this._zurueckSchnappen(k); return; }
                if (ziel) { this._aufSternbild(k, ziel); return; }
                if (dy > 140 || vy > 0.7) { this._kartenWurf(k, dx + vx * 200, window.innerHeight); return; }
                this._zurueckSchnappen(k);
            };
            k.addEventListener('pointerup', ende);
            k.addEventListener('pointercancel', ende);
        },

        /** Sternbild unter dem Finger (oder nach einem Wurf nach oben darüber) hervorheben. */
        _zielMarkieren(x, y, dy, vy = 0) {
            let ziel = null;
            const karten = [...(this.sbReihe?.children || [])];
            const reihe = this.sbReihe?.getBoundingClientRect();
            karten.forEach(karte => {
                const r = karte.getBoundingClientRect();
                const drin = x >= r.left && x <= r.right && (y <= r.bottom + 24 || (vy < -0.8 && reihe && y < reihe.bottom + 260));
                if (drin && !ziel && karte.dataset.id !== this._sb()?.aktiv) ziel = karte;
            });
            karten.forEach(karte => karte.classList.toggle('ziel', karte === ziel));
            this.wegZiel?.classList.toggle('bereit', !ziel && dy > 140);
            return ziel;
        },

        _zurueckSchnappen(k) {
            k.style.removeProperty('translate');
            k.style.removeProperty('rotate');
        },

        _aufSternbild(k, ziel) {
            let sbId = ziel.dataset.id;
            if (sbId === 'neu') sbId = this._neuesSternbild()?.id;
            if (!sbId || !this._verschieben(k.dataset.id, sbId)) { this._zurueckSchnappen(k); return; }
            ton('default-select');
            const r = ziel.getBoundingClientRect();
            const kr = k.getBoundingClientRect();
            const a = this._anim();
            const fertig = () => this._ueberRendern();
            if (!a) { fertig(); return; }
            const [tx, ty] = (k.style.translate || '0px 0px').split(' ').map(parseFloat);
            const zx = tx + (r.left + r.width / 2) - (kr.left + kr.width / 2);
            const zy = ty + (r.top + r.height / 2) - (kr.top + kr.height / 2);
            k.animate([
                { translate: `${tx || 0}px ${ty || 0}px`, opacity: 1 },
                { translate: `${zx}px ${zy}px`, scale: 0.15, opacity: 0.2 }
            ], { duration: 320 * a.faktor, easing: 'cubic-bezier(.3, .7, .3, 1)', fill: 'forwards' }).finished.then(() => {
                ziel.animate([{ scale: 1 }, { scale: 1.08 }, { scale: 1 }], { duration: 300, easing: a.kurve });
                fertig();
            }).catch(fertig);
        },

        /** Nach unten werfen = App schließen. */
        _kartenWurf(k, zx, zy) {
            const id = k.dataset.id;
            const a = this._anim();
            const schliessen = () => {
                wm()?.closeWindow?.(id);
                this._ueberRendern();
            };
            ton('menu-close');
            if (!a) { schliessen(); return; }
            const [tx, ty] = (k.style.translate || '0px 0px').split(' ').map(parseFloat);
            k.animate([
                { translate: `${tx || 0}px ${ty || 0}px`, opacity: 1 },
                { translate: `${zx}px ${zy}px`, rotate: `${zx * 0.08}deg`, opacity: 0 }
            ], { duration: 300 * a.faktor, easing: 'cubic-bezier(.5, 0, .9, .5)', fill: 'forwards' }).finished.then(schliessen).catch(schliessen);
        },

        // ------------------------------------------------------------------ Teilen (Karte halten)

        _teilenStart(k) {
            const andere = (this._karten || []).filter(x => x !== k);
            navigator.vibrate?.(18);
            const a = this._anim();
            if (!andere.length) {
                this._hinweis('Öffne zuerst eine zweite App zum Teilen');
                if (a) k.animate([{ translate: '0 0' }, { translate: '-10px 0' }, { translate: '10px 0' }, { translate: '0 0' }], { duration: 300 });
                return;
            }
            this._teilenVon = k;
            this.ueber.classList.add('teilen');
            k.classList.add('teilt');
            this._hinweis('Zweite App antippen – sie kommt nach unten');
            ton('default-select');
            if (a) k.animate([{ scale: 1 }, { scale: 0.92 }, { scale: 1 }], { duration: 320 * a.faktor, easing: a.kurve });
            // Gleich die nächste Karte nach vorne holen, damit man sie antippen kann
            this._vorne = this._karten.indexOf(andere.find(x => this._karten.indexOf(x) > this._karten.indexOf(k)) || andere[andere.length - 1]);
            this._faechern();
        },

        _teilenAbbrechen() {
            if (!this._teilenVon) return;
            this._teilenVon.classList.remove('teilt');
            this._teilenVon = null;
            this.ueber?.classList.remove('teilen');
            this._hinweis(null);
        },

        _teilenMit(k) {
            const von = this._teilenVon;
            if (k === von) { this._teilenAbbrechen(); return; }
            const oben = von.dataset.id;
            const unten = k.dataset.id;
            this._teilenAbbrechen();
            this.uebersichtZu(true);
            ton('default-select');
            if (!T().teilen?.(oben, unten)) return;
            const a = this._anim();
            if (!a) return;
            const wins = wm().windows;
            [[wins[oben], -1], [wins[unten], 1]].forEach(([win, r]) => [win.outline, win.content].forEach(node => node.animate([
                { translate: `0 ${r * 60}px`, opacity: 0 }, { translate: '0 0', opacity: 1 }
            ], { duration: 340 * a.faktor, easing: a.kurve })));
        },

        _hinweis(text) {
            const h = this.ueber?.querySelector('.To-ueber-hinweis');
            if (!h) return;
            h.textContent = text || 'Hochwerfen = in ein Sternbild · halten = teilen · daneben tippen = zurück';
            h.classList.toggle('wichtig', Boolean(text));
        },

        _karteOeffnen(k) {
            const id = k.dataset.id;
            const manager = wm();
            const win = manager?.windows?.[id];
            if (!win) { this._ueberRendern(); return; }
            const rect = k.getBoundingClientRect();
            this.uebersichtZu(true);
            ton('default-select');
            if (win.minimized) manager.restoreWindow(id);
            else manager.focusWindow?.(id);
            T()._maximieren?.(id);
            T()._pruefen?.();
            this._oeffnenAnimieren(rect);
        }
    });

    window.TouchOrbit = OrbitTouch;
    const anmelden = () => window.Touch?.registrieren('orbit', OrbitTouch);
    if (window.Touch) anmelden();
    else document.addEventListener('DOMContentLoaded', anmelden, { once: true });
})();
